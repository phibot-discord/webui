import { createHash } from "node:crypto";
import { phiraAccPercent, phiraRoundDifficulty } from "@/lib/phira-account";
import {
	type CommunitySuonasiManual,
	parseSuonasiOnlineId,
	type SuonasiCatalog,
	type SuonasiChart,
	suonasiLegacyCoverStem,
	suonasiOfflineCoverKey,
	suonasiOfflineCoverPath,
	suonasiOfflineDownloadPath,
} from "@/lib/phira-community";
import { kvKey } from "@/phi/lib/const";
import { evictOldest } from "@/phi/lib/lru";
import { runInBackground } from "./background";
import { getDataHost } from "./data-host";
import type { KvStore } from "./kv";
import { logger } from "./logger";
import {
	errChain,
	outgoingAgent,
	outgoingFetch,
	socketTimeouts,
} from "./outgoing";
import {
	detectImageExt,
	mimeForImageExt,
	type PhiraImageExt,
} from "./phira-images";
import {
	isPhiraR2Stored,
	PHIRA_R2_PREFIX,
	type PhiraR2Store,
	phiraImageR2Key,
	readPhiraR2,
	resetPhiraR2MemCacheForTest,
	writePhiraR2,
	writePhiraR2Verified,
} from "./phira-r2-cache";
import { poolAll } from "./pool";
import { registerMemImage, resetMemImagesForTest } from "./render/mem-images";
import { withTimeout } from "./render-lock";

const DEFAULT_SUONASI_API = "https://suonasios-api.07210700.xyz";
const CLIENT_HEADER = "X-Request-SuonasiAPI-Client";
const FETCH_TIMEOUT_MS = 20_000;
const API_MAX_ATTEMPTS = 2;
const RETRYABLE_STATUS = new Set([502, 503, 504]);
const ACCESS_REFRESH_BUFFER_MS = 2 * 60 * 1000;
const RENEWAL_REFRESH_BUFFER_MS = 5 * 60 * 1000;
const CATALOG_MEM_TTL_MS = 15 * 60 * 1000;
const CATALOG_FRESH_MS = 60 * 60 * 1000;
const CATALOG_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const CATALOG_STALE_MEM_MS = 5 * 60 * 1000;
const CATALOG_FAILED_MEM_MS = 60 * 1000;
const CATALOG_WAIT_MS = 5_000;
const CATALOG_LONG_WAIT_MS = 12_000;
const COVER_MISSING_TTL_MS = 15 * 60 * 1000;
const COVER_MISSING_MAX = 1_000;
const PERMANENT_COVER_MISS = new Set([404, 410]);
const MAX_COVER_BYTES = 8 * 1024 * 1024;
const PACK_FETCH_TIMEOUT_MS = 90_000;
const MAX_PACK_BYTES = 50 * 1024 * 1024;

const suonasiAgent = outgoingAgent(
	{
		connections: 8,
		pipelining: 1,
		keepAliveTimeout: 10_000,
		keepAliveMaxTimeout: 30_000,
		headersTimeout: FETCH_TIMEOUT_MS,
		bodyTimeout: FETCH_TIMEOUT_MS,
		...socketTimeouts(FETCH_TIMEOUT_MS),
	},
	{ retry: false },
);

const suonasiPackAgent = outgoingAgent(
	{
		connections: 4,
		pipelining: 1,
		keepAliveTimeout: 10_000,
		keepAliveMaxTimeout: 30_000,
		headersTimeout: 30_000,
		bodyTimeout: PACK_FETCH_TIMEOUT_MS,
		...socketTimeouts(30_000),
	},
	{ retry: false },
);

export type SuonasiApiErrorCode =
	| "not_configured"
	| "unauthorized"
	| "not_found"
	| "rate_limited"
	| "conflict"
	| "unavailable";

export class SuonasiApiError extends Error {
	code: SuonasiApiErrorCode;
	status: number;
	constructor(code: SuonasiApiErrorCode, status: number, message: string) {
		super(message);
		this.name = "SuonasiApiError";
		this.code = code;
		this.status = status;
	}
}

export function suonasiApiBase(
	env: Record<string, string | undefined> = process.env,
): string {
	return (env.SUONASI_API_URL?.trim() || DEFAULT_SUONASI_API).replace(
		/\/+$/,
		"",
	);
}

export function suonasiCredentials(
	env: Record<string, string | undefined> = process.env,
): { botId: string; botSecret: string } | undefined {
	const botId = env.SUONASI_BOT_ID?.trim() || "";
	const botSecret = env.SUONASI_BOT_SECRET?.trim() || "";
	if (!botId || !botSecret) return undefined;
	return { botId, botSecret };
}

export function suonasiConfigured(
	env: Record<string, string | undefined> = process.env,
): boolean {
	return Boolean(suonasiCredentials(env));
}

export function suonasiBotTokenKey(): string {
	return kvKey("suonasiBotToken", "v1");
}

export function suonasiCatalogKey(): string {
	return kvKey("suonasiCatalog", "v1");
}

type FetchLike = (
	input: string | URL | Request,
	init?: RequestInit,
) => Promise<Response>;

type StoredBotToken = {
	botId: string;
	accessToken: string;
	expiresAtMs: number;
	renewalToken: string;
	renewalExpiresAtMs: number;
};

type RawBotGrant = {
	access_token?: string;
	client_id?: string;
	expires_at?: string;
	renewal_token?: string;
	renewal_expires_at?: string;
};

type RawNativeChart = {
	id?: string;
	name?: string;
	difficulty?: number | null;
	badge?: string;
	cover_url?: string | null;
	updated_at?: string;
};

type RawChartPage = {
	items?: RawNativeChart[];
	next_cursor?: string | null;
	revision?: number;
	total?: number;
	version?: string;
};

type RawScoreRecord = {
	id?: number;
	chart_id?: string;
	source?: string;
	source_record_id?: string;
	score?: number;
	accuracy?: number;
	played_at?: string | null;
	revoked_at?: string | null;
};

type RawScoreExport = {
	user_id?: string;
	player_revision?: number;
	catalog_revision?: number;
	catalog_version?: string;
	records?: RawScoreRecord[];
};

export type SuonasiPlayerPhiraScore = {
	chartId: string;
	onlineChartId: number;
	phiraRecordId: number;
	score: number;
	accuracy: number;
	playedAt: string | null;
};

export type SuonasiPlayerScores = {
	playerRevision: number;
	catalogRevision: number;
	phiraRecords: SuonasiPlayerPhiraScore[];
	manualRecords: Record<string, CommunitySuonasiManual>;
};

let memToken: StoredBotToken | null = null;
let tokenInflight: Promise<StoredBotToken> | null = null;
let tokenInflightForce = false;

let memCatalog: { catalog: SuonasiCatalog; expiresAt: number } | null = null;
let catalogInflight: Promise<SuonasiCatalog> | null = null;
let catalogFailure: { error: SuonasiApiError; until: number } | null = null;

type CoverOutcome = {
	img?: {
		bytes: Buffer;
		ext: PhiraImageExt;
		mime: string;
		r2Key: string;
		stored?: boolean;
	};
	permanent?: boolean;
};

const coverInflight = new Map<string, Promise<CoverOutcome>>();
const missingCovers = new Map<string, number>();

function isCoverMissing(key: string): boolean {
	const until = missingCovers.get(key);
	if (until == null) return false;
	if (until > Date.now()) return true;
	missingCovers.delete(key);
	return false;
}

function rememberCoverMissing(key: string): void {
	missingCovers.delete(key);
	missingCovers.set(key, Date.now() + COVER_MISSING_TTL_MS);
	evictOldest(missingCovers, COVER_MISSING_MAX);
}

export function resetSuonasiCacheForTest() {
	memToken = null;
	tokenInflight = null;
	tokenInflightForce = false;
	memCatalog = null;
	catalogInflight = null;
	catalogFailure = null;
	coverInflight.clear();
	missingCovers.clear();
	resetPhiraR2MemCacheForTest();
	resetMemImagesForTest();
}

function isTokenFresh(
	tok: StoredBotToken | null,
	botId: string,
	now = Date.now(),
): boolean {
	return Boolean(
		tok &&
			tok.botId === botId &&
			tok.accessToken &&
			tok.expiresAtMs - now > ACCESS_REFRESH_BUFFER_MS,
	);
}

function isRenewalFresh(
	tok: StoredBotToken | null,
	botId: string,
	now = Date.now(),
): boolean {
	return Boolean(
		tok &&
			tok.botId === botId &&
			tok.renewalToken &&
			tok.renewalExpiresAtMs - now > RENEWAL_REFRESH_BUFFER_MS,
	);
}

function parseGrant(raw: RawBotGrant, botId: string): StoredBotToken {
	const accessToken = String(raw.access_token ?? "");
	const renewalToken = String(raw.renewal_token ?? "");
	const expiresAtMs = Date.parse(String(raw.expires_at ?? ""));
	const renewalExpiresAtMs = Date.parse(String(raw.renewal_expires_at ?? ""));
	if (
		!accessToken ||
		!renewalToken ||
		!Number.isFinite(expiresAtMs) ||
		!Number.isFinite(renewalExpiresAtMs)
	) {
		throw new SuonasiApiError(
			"unavailable",
			502,
			"Suonasi auth response missing required token fields",
		);
	}
	return {
		botId,
		accessToken,
		expiresAtMs,
		renewalToken,
		renewalExpiresAtMs,
	};
}

async function rawFetch(
	url: string,
	init: {
		method?: string;
		headers?: Record<string, string>;
		body?: string;
	},
	fetchFn?: FetchLike,
	opts: { timeoutMs?: number; dispatcher?: typeof suonasiAgent } = {},
): Promise<Response> {
	const signal = AbortSignal.timeout(opts.timeoutMs ?? FETCH_TIMEOUT_MS);
	const client = process.env.SUONASI_CLIENT_HEADER?.trim();
	const headers = {
		...init.headers,
		...(client ? { [CLIENT_HEADER]: client } : {}),
	};
	if (fetchFn) {
		return fetchFn(url, { ...init, headers, signal });
	}
	return outgoingFetch(url, {
		...init,
		headers,
		redirect: "manual",
		signal,
		dispatcher: opts.dispatcher ?? suonasiAgent,
	});
}

async function resolveStore(
	explicit: KvStore | undefined,
	customFetch: boolean,
): Promise<KvStore | undefined> {
	if (explicit) return explicit;
	if (customFetch) return undefined;
	try {
		return (await getDataHost()).store;
	} catch {
		return undefined;
	}
}

async function readKvJson<T>(
	store: KvStore | undefined,
	key: string,
): Promise<T | null> {
	if (!store) return null;
	try {
		const raw = await store.get(key);
		if (!raw) return null;
		return JSON.parse(raw) as T;
	} catch {
		return null;
	}
}

async function writeKvJson(
	store: KvStore | undefined,
	key: string,
	value: unknown,
	ttlMs: number,
): Promise<void> {
	if (!store) return;
	try {
		await store.set(key, JSON.stringify(value), {
			ttlMs: Math.max(60_000, ttlMs),
			background: true,
		});
	} catch {}
}

async function postBotAuth(
	path: string,
	payload: Record<string, string>,
	opts: { base: string; fetchFn?: FetchLike },
): Promise<Response> {
	const url = `${opts.base}${path}`;
	try {
		return await rawFetch(
			url,
			{
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Accept: "application/json",
					"User-Agent": "PhiBot-WebUI",
				},
				body: JSON.stringify(payload),
			},
			opts.fetchFn,
		);
	} catch (err) {
		throw new SuonasiApiError(
			"unavailable",
			502,
			`Suonasi auth request failed (${path}): ${errChain(err)}`,
		);
	}
}

async function acquireToken(opts: {
	creds: { botId: string; botSecret: string };
	base: string;
	forceReissue: boolean;
	fetchFn?: FetchLike;
	store?: KvStore;
}): Promise<StoredBotToken> {
	const { creds, base, forceReissue, fetchFn } = opts;
	const store = await resolveStore(opts.store, Boolean(fetchFn));

	if (!forceReissue) {
		const cachedMem: StoredBotToken | null = memToken;
		if (cachedMem && isTokenFresh(cachedMem, creds.botId)) return cachedMem;
		const kvTok = await readKvJson<StoredBotToken>(store, suonasiBotTokenKey());
		if (kvTok && isTokenFresh(kvTok, creds.botId)) {
			memToken = kvTok;
			return kvTok;
		}
		const candidate =
			cachedMem && isRenewalFresh(cachedMem, creds.botId)
				? cachedMem
				: kvTok && isRenewalFresh(kvTok, creds.botId)
					? kvTok
					: null;
		if (candidate) {
			try {
				const res = await postBotAuth(
					"/api/bot/v1/auth/tokens/renew",
					{ bot_id: creds.botId, renewal_token: candidate.renewalToken },
					{ base, fetchFn },
				);
				if (res.ok) {
					const next = parseGrant(
						(await res.json()) as RawBotGrant,
						creds.botId,
					);
					memToken = next;
					await writeKvJson(
						store,
						suonasiBotTokenKey(),
						next,
						Math.max(60_000, next.renewalExpiresAtMs - Date.now()),
					);
					return next;
				}
				await res.body?.cancel().catch(() => {});
			} catch (err) {
				logger.warn(
					`suonasi token renew failed, falling back to master secret: ${err instanceof Error ? err.message : err}`,
				);
			}
		}
	}

	const res = await postBotAuth(
		"/api/bot/v1/auth/tokens",
		{ bot_id: creds.botId, bot_secret: creds.botSecret },
		{ base, fetchFn },
	);
	if (res.status === 401 || res.status === 403) {
		await res.body?.cancel().catch(() => {});
		throw new SuonasiApiError(
			"unauthorized",
			502,
			`Suonasi bot credentials rejected (${res.status})`,
		);
	}
	if (res.status === 429) {
		await res.body?.cancel().catch(() => {});
		throw new SuonasiApiError("rate_limited", 502, "Suonasi auth rate limited");
	}
	if (!res.ok) {
		const text = await res.text().catch(() => "");
		throw new SuonasiApiError(
			"unavailable",
			502,
			`Suonasi auth HTTP ${res.status}: ${text.slice(0, 160)}`,
		);
	}
	const next = parseGrant((await res.json()) as RawBotGrant, creds.botId);
	memToken = next;
	await writeKvJson(
		store,
		suonasiBotTokenKey(),
		next,
		Math.max(60_000, next.renewalExpiresAtMs - Date.now()),
	);
	return next;
}

export async function getSuonasiAccessToken(
	opts: {
		forceReissue?: boolean;
		fetchFn?: FetchLike;
		store?: KvStore;
		base?: string;
		env?: Record<string, string | undefined>;
	} = {},
): Promise<string> {
	const creds = suonasiCredentials(opts.env);
	if (!creds) {
		throw new SuonasiApiError(
			"not_configured",
			503,
			"SUONASI_BOT_ID / SUONASI_BOT_SECRET not configured",
		);
	}
	if (!opts.forceReissue && memToken && isTokenFresh(memToken, creds.botId)) {
		return memToken.accessToken;
	}
	const base = opts.base ?? suonasiApiBase(opts.env);
	if (opts.fetchFn || opts.store || opts.env) {
		const tok = await acquireToken({
			creds,
			base,
			forceReissue: opts.forceReissue === true,
			fetchFn: opts.fetchFn,
			store: opts.store,
		});
		return tok.accessToken;
	}
	const force = opts.forceReissue === true;
	if (force) {
		memToken = null;
	}
	if (!tokenInflight || (force && !tokenInflightForce)) {
		const job = acquireToken({
			creds,
			base,
			forceReissue: force,
		}).finally(() => {
			if (tokenInflight === job) {
				tokenInflight = null;
				tokenInflightForce = false;
			}
		});
		tokenInflight = job;
		tokenInflightForce = force;
	}
	return (await tokenInflight).accessToken;
}

async function suonasiGetResponse(
	path: string,
	opts: {
		accept?: string;
		fetchFn?: FetchLike;
		store?: KvStore;
		base?: string;
		env?: Record<string, string | undefined>;
		timeoutMs?: number;
		dispatcher?: typeof suonasiAgent;
	} = {},
): Promise<Response> {
	const base = opts.base ?? suonasiApiBase(opts.env);
	const url = `${base}${path}`;
	let forceReissue = false;
	let lastErr: SuonasiApiError | undefined;

	for (let attempt = 1; attempt <= API_MAX_ATTEMPTS; attempt++) {
		const token = await getSuonasiAccessToken({
			forceReissue,
			fetchFn: opts.fetchFn,
			store: opts.store,
			base,
			env: opts.env,
		});
		let res: Response;
		try {
			res = await rawFetch(
				url,
				{
					method: "GET",
					headers: {
						Authorization: `Bearer ${token}`,
						Accept: opts.accept ?? "application/json",
						"User-Agent": "PhiBot-WebUI",
					},
				},
				opts.fetchFn,
				{ timeoutMs: opts.timeoutMs, dispatcher: opts.dispatcher },
			);
		} catch (err) {
			lastErr = new SuonasiApiError(
				"unavailable",
				502,
				`Suonasi GET ${path} failed: ${errChain(err)}`,
			);
			if (attempt < API_MAX_ATTEMPTS) continue;
			throw lastErr;
		}
		if (res.status === 401 && !forceReissue) {
			await res.body?.cancel().catch(() => {});
			memToken = null;
			forceReissue = true;
			continue;
		}
		if (RETRYABLE_STATUS.has(res.status) && attempt < API_MAX_ATTEMPTS) {
			await res.body?.cancel().catch(() => {});
			continue;
		}
		return res;
	}
	throw (
		lastErr ??
		new SuonasiApiError("unavailable", 502, `Suonasi GET ${path} failed`)
	);
}

async function suonasiGetJson<T>(
	path: string,
	opts: {
		fetchFn?: FetchLike;
		store?: KvStore;
		base?: string;
		env?: Record<string, string | undefined>;
	} = {},
): Promise<T> {
	const res = await suonasiGetResponse(path, opts);
	if (res.status === 404) {
		await res.body?.cancel().catch(() => {});
		throw new SuonasiApiError(
			"not_found",
			404,
			`Suonasi resource not found: ${path}`,
		);
	}
	if (res.status === 409) {
		await res.body?.cancel().catch(() => {});
		throw new SuonasiApiError("conflict", 409, `Suonasi conflict on ${path}`);
	}
	if (res.status === 429) {
		await res.body?.cancel().catch(() => {});
		throw new SuonasiApiError("rate_limited", 502, "Suonasi API rate limited");
	}
	if (res.status === 401 || res.status === 403) {
		await res.body?.cancel().catch(() => {});
		throw new SuonasiApiError(
			"unauthorized",
			502,
			`Suonasi API auth error ${res.status}`,
		);
	}
	if (!res.ok) {
		const body = await res.text().catch(() => "");
		throw new SuonasiApiError(
			"unavailable",
			502,
			`Suonasi API ${res.status} on ${path}: ${body.slice(0, 180)}`,
		);
	}
	return (await res.json()) as T;
}

function normSuonasiChart(raw: RawNativeChart): SuonasiChart | null {
	const id = typeof raw.id === "string" ? raw.id.trim() : "";
	if (!id) return null;
	const onlineChartId = parseSuonasiOnlineId(id);
	const rawDiff = raw.difficulty;
	const difficulty =
		typeof rawDiff === "number" && Number.isFinite(rawDiff) && rawDiff >= 0
			? phiraRoundDifficulty(rawDiff)
			: null;
	return {
		id,
		name: String(raw.name ?? "").trim() || `Chart ${id}`,
		difficulty,
		badge: typeof raw.badge === "string" ? raw.badge : "",
		coverUrl:
			typeof raw.cover_url === "string" && raw.cover_url.trim()
				? raw.cover_url.trim()
				: null,
		onlineChartId,
		isOffline: onlineChartId === null,
		updatedAt: String(raw.updated_at ?? ""),
	};
}

async function loadCatalogFromApi(opts: {
	fetchFn?: FetchLike;
	store?: KvStore;
	base?: string;
	env?: Record<string, string | undefined>;
}): Promise<SuonasiCatalog> {
	for (let run = 0; run < 2; run++) {
		const charts: SuonasiChart[] = [];
		let cursor: string | null = null;
		let revision = 0;
		let version = "";
		let total = 0;
		let conflicted = false;

		for (let pageIndex = 0; pageIndex < 40; pageIndex++) {
			const query = new URLSearchParams({ limit: "200" });
			if (cursor) query.set("cursor", cursor);
			let page: RawChartPage;
			try {
				page = await suonasiGetJson<RawChartPage>(
					`/api/bot/v1/charts?${query}`,
					opts,
				);
			} catch (err) {
				if (err instanceof SuonasiApiError && err.code === "conflict") {
					conflicted = true;
					break;
				}
				throw err;
			}
			revision = Number(page.revision ?? revision);
			version = String(page.version ?? version);
			total = Number(page.total ?? total);
			for (const raw of page.items ?? []) {
				const chart = normSuonasiChart(raw);
				if (chart) charts.push(chart);
			}
			cursor =
				typeof page.next_cursor === "string" && page.next_cursor
					? page.next_cursor
					: null;
			if (!cursor) break;
		}
		if (conflicted) continue;
		if (!charts.length) {
			throw new SuonasiApiError(
				"unavailable",
				502,
				"Suonasi catalog came back empty",
			);
		}

		return {
			revision,
			version,
			total: total || charts.length,
			charts,
			fetchedAt: new Date().toISOString(),
		};
	}
	throw new SuonasiApiError(
		"conflict",
		502,
		"Suonasi catalog changed repeatedly during pagination",
	);
}

async function readSavedCatalog(
	store: KvStore | undefined,
): Promise<SuonasiCatalog | null> {
	const saved = await readKvJson<SuonasiCatalog>(store, suonasiCatalogKey());
	return saved && Array.isArray(saved.charts) && saved.charts.length > 0
		? saved
		: null;
}

export async function fetchSuonasiCatalog(
	opts: {
		force?: boolean;
		fetchFn?: FetchLike;
		store?: KvStore;
		base?: string;
		env?: Record<string, string | undefined>;
		waitMs?: number;
	} = {},
): Promise<SuonasiCatalog> {
	const custom = Boolean(opts.fetchFn || opts.store || opts.env);
	const now = Date.now();
	if (!custom && !opts.force) {
		if (memCatalog && memCatalog.expiresAt > now) return memCatalog.catalog;
		if (catalogFailure && catalogFailure.until > now) {
			throw catalogFailure.error;
		}
	}
	const store = await resolveStore(opts.store, Boolean(opts.fetchFn));
	const saved = await readSavedCatalog(store);
	if (saved && !opts.force) {
		const age = now - (Date.parse(saved.fetchedAt) || 0);
		if (age < CATALOG_FRESH_MS) {
			if (!custom) {
				memCatalog = {
					catalog: saved,
					expiresAt: now + Math.min(CATALOG_MEM_TTL_MS, CATALOG_FRESH_MS - age),
				};
			}
			return saved;
		}
	}

	const refresh = async () => {
		let catalog: SuonasiCatalog;
		try {
			catalog = await loadCatalogFromApi(opts);
		} catch (err) {
			logger.warn(
				`suonasi catalog refresh failed, ${saved ? `keeping the copy from ${saved.fetchedAt}` : "no saved copy"}: ${err instanceof Error ? err.message : err}`,
			);
			throw err;
		}
		await writeKvJson(store, suonasiCatalogKey(), catalog, CATALOG_KEEP_MS);
		if (!custom) {
			memCatalog = { catalog, expiresAt: Date.now() + CATALOG_MEM_TTL_MS };
		}
		return catalog;
	};

	let job: Promise<SuonasiCatalog>;
	if (custom) {
		job = refresh();
	} else {
		catalogInflight ??= refresh().finally(() => {
			catalogInflight = null;
		});
		job = catalogInflight;
	}

	const knownDown = !custom && memCatalog?.catalog.stale === true;
	const patience =
		opts.force || !saved
			? CATALOG_LONG_WAIT_MS
			: knownDown
				? 0
				: CATALOG_WAIT_MS;
	try {
		return await withTimeout(job, opts.waitMs ?? patience, "Suonasi catalog");
	} catch (err) {
		runInBackground(job);
		if (saved) {
			const catalog: SuonasiCatalog = { ...saved, stale: true };
			if (!custom) {
				memCatalog = { catalog, expiresAt: Date.now() + CATALOG_STALE_MEM_MS };
			}
			return catalog;
		}
		const error =
			err instanceof SuonasiApiError
				? err
				: new SuonasiApiError("unavailable", 502, errChain(err));
		if (!custom) {
			catalogFailure = { error, until: Date.now() + CATALOG_FAILED_MEM_MS };
		}
		throw error;
	}
}

export async function fetchSuonasiPlayerScores(
	phiraId: number,
	opts: {
		fetchFn?: FetchLike;
		store?: KvStore;
		base?: string;
		env?: Record<string, string | undefined>;
	} = {},
): Promise<SuonasiPlayerScores> {
	const raw = await suonasiGetJson<RawScoreExport>(
		`/api/bot/v1/rks/players/${phiraId}/score-history/export`,
		opts,
	);
	const phiraRecords: SuonasiPlayerPhiraScore[] = [];
	const manualRecords: Record<string, CommunitySuonasiManual> = {};

	for (const rec of raw.records ?? []) {
		if (rec.revoked_at) continue;
		const chartId = typeof rec.chart_id === "string" ? rec.chart_id.trim() : "";
		if (!chartId) continue;
		const score = Math.max(
			0,
			Math.min(1_000_000, Math.round(Number(rec.score ?? 0))),
		);
		const accuracy = phiraAccPercent(Number(rec.accuracy ?? 0));
		const playedAt = typeof rec.played_at === "string" ? rec.played_at : null;

		if (rec.source === "phira") {
			const onlineChartId = parseSuonasiOnlineId(chartId);
			const phiraRecordId = Number(rec.source_record_id ?? 0);
			if (
				onlineChartId != null &&
				Number.isInteger(phiraRecordId) &&
				phiraRecordId > 0
			) {
				phiraRecords.push({
					chartId,
					onlineChartId,
					phiraRecordId,
					score,
					accuracy,
					playedAt,
				});
			}
		} else if (rec.source === "manual") {
			const cur = manualRecords[chartId];
			if (
				!cur ||
				accuracy > cur.accuracy ||
				(accuracy === cur.accuracy && score > cur.score)
			) {
				manualRecords[chartId] = { score, accuracy, playedAt };
			}
		}
	}

	return {
		playerRevision: Number(raw.player_revision ?? 0),
		catalogRevision: Number(raw.catalog_revision ?? 0),
		phiraRecords,
		manualRecords,
	};
}

async function readImageCapped(
	res: Response,
	maxBytes: number,
): Promise<Buffer | undefined> {
	const declared = Number(res.headers.get("content-length"));
	if (Number.isFinite(declared) && declared > maxBytes) {
		await res.body?.cancel().catch(() => {});
		return undefined;
	}
	const reader = res.body?.getReader();
	if (!reader) {
		const ab = await res.arrayBuffer();
		if (!ab.byteLength || ab.byteLength > maxBytes) return undefined;
		return Buffer.from(ab);
	}
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > maxBytes) {
			await reader.cancel().catch(() => {});
			return undefined;
		}
		chunks.push(value);
	}
	return size ? Buffer.concat(chunks, size) : undefined;
}

export function suonasiOfflineCoverR2Key(
	coverPath: string,
	base = suonasiApiBase(),
): string {
	return phiraImageR2Key(`suonasi:${base}${coverPath}`);
}

export function suonasiLegacyCoverR2Key(stem: string): string {
	const hash = createHash("sha256")
		.update(stem.trim().toLowerCase())
		.digest("hex")
		.slice(0, 32);
	return `${PHIRA_R2_PREFIX}/suonasi-legacy/${hash}`;
}

async function fetchSuonasiOfflineCoverOutcome(
	rawCoverUrl: string | null | undefined,
	opts: {
		fetchFn?: FetchLike;
		store?: KvStore;
		r2?: PhiraR2Store;
		base?: string;
		env?: Record<string, string | undefined>;
		awaitR2?: boolean;
		cachedOnly?: boolean;
	} = {},
): Promise<CoverOutcome> {
	const path = suonasiOfflineCoverPath(rawCoverUrl);
	const legacyStem = path ? null : suonasiLegacyCoverStem(rawCoverUrl);
	if (!path && !legacyStem) return { permanent: true };
	const custom = Boolean(opts.fetchFn || opts.store || opts.r2 || opts.env);

	if (legacyStem) {
		const r2Key = suonasiLegacyCoverR2Key(legacyStem);
		if (!custom && isCoverMissing(r2Key)) return { permanent: true };
		const cached = await readPhiraR2(r2Key, opts.r2);
		if (!cached?.byteLength) {
			if (!custom) rememberCoverMissing(r2Key);
			return { permanent: true };
		}
		const ext = detectImageExt(cached);
		if (!ext) return { permanent: true };
		return {
			img: {
				bytes: cached,
				ext,
				mime: mimeForImageExt(ext),
				r2Key,
				stored: Boolean(opts.r2) || isPhiraR2Stored(r2Key),
			},
		};
	}

	const apiPath = path!;
	const base = opts.base ?? suonasiApiBase(opts.env);
	const r2Key = suonasiOfflineCoverR2Key(apiPath, base);
	if (!custom && isCoverMissing(r2Key)) return { permanent: true };

	const load = async (): Promise<CoverOutcome> => {
		const cached = await readPhiraR2(r2Key, opts.r2);
		if (cached?.byteLength) {
			const ext = detectImageExt(cached);
			if (ext) {
				return {
					img: {
						bytes: cached,
						ext,
						mime: mimeForImageExt(ext),
						r2Key,
						stored: Boolean(opts.r2) || isPhiraR2Stored(r2Key),
					},
				};
			}
		}
		if (opts.cachedOnly) return { permanent: false };
		let res: Response;
		try {
			res = await suonasiGetResponse(apiPath, {
				accept: "image/*",
				fetchFn: opts.fetchFn,
				store: opts.store,
				base,
				env: opts.env,
			});
		} catch {
			return { permanent: false };
		}
		if (!res.ok) {
			await res.body?.cancel().catch(() => {});
			const permanent = PERMANENT_COVER_MISS.has(res.status);
			if (permanent && !custom) rememberCoverMissing(r2Key);
			return { permanent };
		}
		const bytes = await readImageCapped(res, MAX_COVER_BYTES);
		if (!bytes) return { permanent: false };
		const ext = detectImageExt(bytes);
		if (!ext) return { permanent: false };
		const mime = mimeForImageExt(ext);
		let stored = false;
		if (opts.awaitR2) {
			stored = await writePhiraR2Verified(r2Key, bytes, mime, opts.r2);
		} else {
			void writePhiraR2(r2Key, bytes, mime, opts.r2);
		}
		return { img: { bytes, ext, mime, r2Key, stored } };
	};

	if (custom || opts.awaitR2 || opts.cachedOnly) return load();
	let job = coverInflight.get(apiPath);
	if (!job) {
		job = load().finally(() => coverInflight.delete(apiPath));
		coverInflight.set(apiPath, job);
	}
	return job;
}

export async function fetchSuonasiOfflineCover(
	rawCoverUrl: string | null | undefined,
	opts: {
		fetchFn?: FetchLike;
		store?: KvStore;
		r2?: PhiraR2Store;
		base?: string;
		env?: Record<string, string | undefined>;
		awaitR2?: boolean;
		cachedOnly?: boolean;
	} = {},
): Promise<
	| {
			bytes: Buffer;
			ext: PhiraImageExt;
			mime: string;
			r2Key: string;
			stored?: boolean;
	  }
	| undefined
> {
	return (await fetchSuonasiOfflineCoverOutcome(rawCoverUrl, opts)).img;
}

type RawOfflineChartMeta = {
	chart?: RawNativeChart;
	number?: number;
	filename?: string;
	size?: number;
	download_url?: string;
	cover_url?: string;
	original_cover_url?: string;
};

export type SuonasiOfflineChartMeta = {
	id: string;
	number: number;
	name: string;
	difficulty: number | null;
	badge: string;
	filename: string;
	size: number;
	downloadPath: string;
	coverPath: string | null;
	updatedAt: string;
};

export async function fetchSuonasiOfflineChartMeta(
	id: string,
	opts: {
		fetchFn?: FetchLike;
		store?: KvStore;
		base?: string;
		env?: Record<string, string | undefined>;
	} = {},
): Promise<SuonasiOfflineChartMeta | null> {
	const cleanId = id.trim();
	if (!cleanId) return null;
	let raw: RawOfflineChartMeta;
	try {
		raw = await suonasiGetJson<RawOfflineChartMeta>(
			`/api/bot/v1/offline-charts/${encodeURIComponent(cleanId)}`,
			opts,
		);
	} catch (err) {
		if (err instanceof SuonasiApiError && err.code === "not_found") {
			return null;
		}
		throw err;
	}
	const chart = raw.chart ? normSuonasiChart(raw.chart) : null;
	const downloadPath = suonasiOfflineDownloadPath(raw.download_url);
	if (!chart || !downloadPath) return null;
	const filename =
		typeof raw.filename === "string" && raw.filename.trim()
			? raw.filename.trim()
			: `${chart.name || chart.id}.zip`;
	const size = Number(raw.size ?? 0);
	return {
		id: chart.id,
		number: Number(raw.number ?? 0),
		name: chart.name,
		difficulty: chart.difficulty,
		badge: chart.badge,
		filename,
		size: Number.isFinite(size) && size > 0 ? Math.round(size) : 0,
		downloadPath,
		coverPath: suonasiOfflineCoverPath(raw.cover_url ?? chart.coverUrl),
		updatedAt: chart.updatedAt,
	};
}

function isZipBytes(bytes: Uint8Array): boolean {
	return (
		bytes.byteLength >= 4 &&
		bytes[0] === 0x50 &&
		bytes[1] === 0x4b &&
		(bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
		(bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08)
	);
}

export async function fetchSuonasiOfflinePackBytes(
	rawDownloadUrl: string | null | undefined,
	opts: {
		fetchFn?: FetchLike;
		store?: KvStore;
		base?: string;
		env?: Record<string, string | undefined>;
	} = {},
): Promise<Buffer | undefined> {
	const path = suonasiOfflineDownloadPath(rawDownloadUrl);
	if (!path) return undefined;
	const res = await suonasiGetResponse(path, {
		accept: "application/zip, application/octet-stream",
		fetchFn: opts.fetchFn,
		store: opts.store,
		base: opts.base,
		env: opts.env,
		timeoutMs: PACK_FETCH_TIMEOUT_MS,
		dispatcher: suonasiPackAgent,
	});
	if (res.status === 404) {
		await res.body?.cancel().catch(() => {});
		return undefined;
	}
	if (!res.ok) {
		await res.body?.cancel().catch(() => {});
		throw new SuonasiApiError(
			"unavailable",
			502,
			`Suonasi offline pack HTTP ${res.status}`,
		);
	}
	const bytes = await readImageCapped(res, MAX_PACK_BYTES);
	if (!bytes || !isZipBytes(bytes)) return undefined;
	return bytes;
}

export async function prefetchSuonasiOfflineCovers(
	coverUrls: readonly string[],
	opts: {
		concurrency?: number;
		ref?: boolean;
		cachedOnly?: boolean;
		fetchFn?: FetchLike;
		store?: KvStore;
		r2?: PhiraR2Store;
		base?: string;
		env?: Record<string, string | undefined>;
	} = {},
): Promise<{
	map: Map<string, string>;
	failed: number;
	transientFailed: number;
}> {
	const unique = new Map<string, string>();
	for (const raw of coverUrls) {
		const key = suonasiOfflineCoverKey(raw);
		if (key && !unique.has(key)) unique.set(key, raw);
	}
	const map = new Map<string, string>();
	if (!unique.size) return { map, failed: 0, transientFailed: 0 };

	let failed = 0;
	let transientFailed = 0;
	await poolAll(
		[...unique.entries()],
		opts.concurrency ?? 8,
		async ([key, raw]) => {
			const res = await fetchSuonasiOfflineCoverOutcome(raw, opts);
			if (res.img) {
				const src =
					(opts.ref
						? registerMemImage(res.img.r2Key, res.img.bytes, res.img.ext)
						: undefined) ??
					`data:${res.img.mime};base64,${res.img.bytes.toString("base64")}`;
				map.set(key, src);
			} else {
				failed += 1;
				if (!res.permanent) transientFailed += 1;
			}
		},
	);
	return { map, failed, transientFailed };
}
