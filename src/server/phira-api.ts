import { createHash } from "node:crypto";
import {
	type PhiraChart,
	type PhiraLdbItem,
	type PhiraPoolEntry,
	type PhiraRecord,
	type PhiraRecordPool,
	type PhiraSnapshot,
	type PhiraUser,
	phiraAccPercent,
	phiraRecordRks,
	phiraRoundDifficulty,
} from "@/lib/phira-account";
import { PHI_SYNC_ORIGIN, PROXY_KEY_HEADER } from "@/phi/lib/const";
import { logger } from "./logger";
import {
	errChain,
	outgoingAgent,
	outgoingFetch,
	socketTimeouts,
} from "./outgoing";
import {
	type PhiraR2Store,
	readPhiraChartCache,
	writePhiraChartCache,
} from "./phira-r2-cache";
import { poolAll } from "./pool";

const DEFAULT_PHIRA_API = "https://phira.5wyxi.com";
const DEFAULT_PHIRA_PROXY = `${PHI_SYNC_ORIGIN}/phira-proxy`;
const PHIRA_PROXY_HOST =
	/(?:^|\.)5wyxi\.com$|(?:^|\.)phira\.cn$|(?:^|\.)phira\.moe$|(?:^|\.)mivik\.cn$/i;
/** Above ill-sync's ~20s hedged budget so 504s arrive cleanly before aborting */
const FETCH_TIMEOUT_MS = 25_000;
const API_MAX_ATTEMPTS = 3;
const RETRYABLE_STATUS = new Set([502, 503, 504]);
const BATCH_CHUNK = 50;
const MAX_STORED_CHARTS = 400;

const phiraApiAgent = outgoingAgent(
	{
		connections: 12,
		pipelining: 1,
		keepAliveTimeout: 10_000,
		keepAliveMaxTimeout: 30_000,
		headersTimeout: FETCH_TIMEOUT_MS,
		bodyTimeout: FETCH_TIMEOUT_MS,
		...socketTimeouts(FETCH_TIMEOUT_MS),
	},
	{ retry: false },
);

export type PhiraApiErrorCode = "not_found" | "rate_limited" | "unavailable";

export class PhiraApiError extends Error {
	code: PhiraApiErrorCode;
	status: number;
	constructor(code: PhiraApiErrorCode, status: number, message: string) {
		super(message);
		this.name = "PhiraApiError";
		this.code = code;
		this.status = status;
	}
}

export function phiraApiBase(
	env: Record<string, string | undefined> = process.env,
): string {
	return (env.PHIRA_API_URL?.trim() || DEFAULT_PHIRA_API).replace(/\/+$/, "");
}

/** Routes Phira calls through ill-sync (/phira-proxy) since Vercel cannot reliably SYN to CN IPs */
export function phiraProxyConfig(
	env: Record<string, string | undefined> = process.env,
): { url: string; key: string } | undefined {
	const raw = env.PHIRA_PROXY_URL;
	if (raw === "" || raw?.trim().toLowerCase() === "off") return undefined;
	const key = env.PHI_PROXY_KEY?.trim() || "";
	if (!key) return undefined;
	const url = (raw?.trim() || DEFAULT_PHIRA_PROXY).replace(/\/+$/, "");
	return { url, key };
}

export function shouldProxyPhiraUrl(
	targetUrl: string,
	env: Record<string, string | undefined> = process.env,
): { url: string; key: string } | undefined {
	const proxy = phiraProxyConfig(env);
	if (!proxy) return undefined;
	try {
		const parsed = new URL(targetUrl);
		if (parsed.protocol !== "https:") return undefined;
		if (
			!PHIRA_PROXY_HOST.test(parsed.hostname) &&
			!env.PHIRA_PROXY_URL?.trim()
		) {
			return undefined;
		}
		return proxy;
	} catch {
		return undefined;
	}
}

type FetchLike = (
	input: string | URL | Request,
	init?: RequestInit,
) => Promise<Response>;

type RawRecord = {
	id: number;
	player: number;
	chart: number;
	score: number;
	accuracy: number;
	perfect: number;
	good: number;
	bad: number;
	miss: number;
	speed?: number;
	max_combo?: number;
	full_combo?: boolean;
	best?: boolean;
	best_std?: boolean;
	mods?: number;
	time: string;
	std?: number | null;
	std_score?: number | null;
	rank?: number;
};

type RawUser = {
	id: number;
	name: string;
	avatar?: string | null;
	badges?: string[];
	badgeNames?: Record<string, string>;
	language?: string;
	bio?: string | null;
	exp?: number;
	rks?: number;
	roles?: number;
	joined?: string;
	last_login?: string;
	banned?: boolean;
	follower_count?: number;
	following_count?: number;
};

type RawChart = {
	id: number;
	name: string;
	level?: string;
	difficulty?: number;
	charter?: string;
	composer?: string;
	illustrator?: string;
	description?: string | null;
	ranked?: boolean;
	reviewed?: boolean;
	stable?: boolean;
	stableRequest?: boolean;
	illustration?: string;
	preview?: string;
	file?: string;
	uploader?: number;
	tags?: string[];
	rating?: number | null;
	ratingCount?: number | null;
	created?: string;
	updated?: string;
	chartUpdated?: string;
};

type RawPool = {
	bestPool?: PhiraPoolEntry[];
	recentPool?: PhiraPoolEntry[];
	rks?: number;
};

function normUser(raw: RawUser): PhiraUser {
	return {
		id: Number(raw.id),
		name: String(raw.name ?? ""),
		avatar: raw.avatar ? String(raw.avatar) : null,
		badges: Array.isArray(raw.badges) ? raw.badges.map(String) : [],
		badgeNames:
			raw.badgeNames && typeof raw.badgeNames === "object"
				? Object.fromEntries(
						Object.entries(raw.badgeNames).map(([k, v]) => [k, String(v)]),
					)
				: {},
		language: String(raw.language ?? "en"),
		bio: raw.bio != null ? String(raw.bio) : null,
		exp: Number(raw.exp ?? 0),
		rks: Number(raw.rks ?? 0),
		roles: Number(raw.roles ?? 0),
		joined: String(raw.joined ?? ""),
		lastLogin: String(raw.last_login ?? ""),
		banned: Boolean(raw.banned),
		followerCount:
			typeof raw.follower_count === "number" ? raw.follower_count : undefined,
		followingCount:
			typeof raw.following_count === "number" ? raw.following_count : undefined,
	};
}

function normRecord(raw: RawRecord): PhiraRecord {
	return {
		id: Number(raw.id),
		player: Number(raw.player),
		chart: Number(raw.chart),
		score: Number(raw.score ?? 0),
		accuracy: Number(raw.accuracy ?? 0),
		perfect: Number(raw.perfect ?? 0),
		good: Number(raw.good ?? 0),
		bad: Number(raw.bad ?? 0),
		miss: Number(raw.miss ?? 0),
		speed: Number(raw.speed ?? 1),
		maxCombo: Number(raw.max_combo ?? 0),
		fullCombo: Boolean(raw.full_combo),
		best: Boolean(raw.best),
		bestStd: typeof raw.best_std === "boolean" ? raw.best_std : undefined,
		mods: Number(raw.mods ?? 0),
		time: String(raw.time ?? ""),
		std: typeof raw.std === "number" ? raw.std : null,
		stdScore: typeof raw.std_score === "number" ? raw.std_score : null,
	};
}

function normChart(raw: RawChart): PhiraChart {
	return {
		id: Number(raw.id),
		name: String(raw.name ?? ""),
		level: String(raw.level ?? ""),
		difficulty: phiraRoundDifficulty(Number(raw.difficulty ?? 0)),
		charter: String(raw.charter ?? ""),
		composer: String(raw.composer ?? ""),
		illustrator: String(raw.illustrator ?? ""),
		description: raw.description != null ? String(raw.description) : null,
		ranked: Boolean(raw.ranked),
		reviewed: Boolean(raw.reviewed),
		stable: Boolean(raw.stable),
		stableRequest: Boolean(raw.stableRequest),
		illustration: String(raw.illustration ?? ""),
		preview: String(raw.preview ?? ""),
		file: String(raw.file ?? ""),
		uploader: Number(raw.uploader ?? 0),
		tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
		rating: typeof raw.rating === "number" ? raw.rating : null,
		ratingCount: typeof raw.ratingCount === "number" ? raw.ratingCount : null,
		created: String(raw.created ?? ""),
		updated: String(raw.updated ?? ""),
		chartUpdated: String(raw.chartUpdated ?? ""),
	};
}

function normPoolEntries(entries: unknown): PhiraPoolEntry[] {
	if (!Array.isArray(entries)) return [];
	const out: PhiraPoolEntry[] = [];
	for (const e of entries) {
		if (!e || typeof e !== "object") continue;
		const item = e as Record<string, unknown>;
		const record = Number(item.record);
		const chart = Number(item.chart);
		const rks = Number(item.rks);
		if (
			Number.isFinite(record) &&
			Number.isFinite(chart) &&
			Number.isFinite(rks)
		) {
			out.push({ record, chart, rks });
		}
	}
	return out;
}

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function phiraGet<T>(
	path: string,
	opts: { allow404?: boolean; fetchFn?: FetchLike; base?: string } = {},
): Promise<T | null> {
	const base = opts.base ?? phiraApiBase();
	const url = `${base}${path}`;
	const headers: Record<string, string> = {
		Accept: "application/json",
		"User-Agent": "PhiBot-WebUI",
	};
	const retryPauseMs = opts.fetchFn ? 0 : 250;

	let lastErr: PhiraApiError | undefined;
	for (let attempt = 1; attempt <= API_MAX_ATTEMPTS; attempt++) {
		const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
		let res: Response;
		try {
			if (opts.fetchFn) {
				res = await opts.fetchFn(url, { headers, signal });
			} else {
				const proxy = shouldProxyPhiraUrl(url);
				if (proxy) {
					res = await outgoingFetch(proxy.url, {
						headers: {
							...headers,
							[PROXY_KEY_HEADER]: proxy.key,
							"x-phira-target": url,
						},
						signal,
						dispatcher: phiraApiAgent,
					});
				} else {
					res = await outgoingFetch(url, {
						headers,
						signal,
						dispatcher: phiraApiAgent,
					});
				}
			}
		} catch (err) {
			const detail = errChain(err);
			logger.warn(
				`phira api ${path} attempt ${attempt}/${API_MAX_ATTEMPTS} failed: ${detail}`,
			);
			lastErr = new PhiraApiError(
				"unavailable",
				502,
				`Phira API request failed (${path}): ${detail}`,
			);
			if (attempt < API_MAX_ATTEMPTS) {
				if (retryPauseMs > 0) await delay(retryPauseMs * attempt);
				continue;
			}
			throw lastErr;
		}
		if (res.status === 404 && opts.allow404) return null;
		if (res.status === 404) {
			throw new PhiraApiError(
				"not_found",
				404,
				`Phira resource not found: ${path}`,
			);
		}
		if (res.status === 429) {
			throw new PhiraApiError("rate_limited", 429, "Phira API rate limited");
		}
		if (!res.ok) {
			const body = await res.text().catch(() => "");
			lastErr = new PhiraApiError(
				"unavailable",
				res.status >= 500 ? 502 : res.status,
				`Phira API ${res.status} on ${path}: ${body.slice(0, 200)}`,
			);
			if (RETRYABLE_STATUS.has(res.status) && attempt < API_MAX_ATTEMPTS) {
				logger.warn(
					`phira api ${path} attempt ${attempt}/${API_MAX_ATTEMPTS} returned ${res.status}, retrying`,
				);
				if (retryPauseMs > 0) await delay(retryPauseMs * attempt);
				continue;
			}
			throw lastErr;
		}
		return (await res.json()) as T;
	}
	throw (
		lastErr ??
		new PhiraApiError("unavailable", 502, `Phira API request failed (${path})`)
	);
}

export async function fetchPhiraUser(
	id: number,
	fetchFn?: FetchLike,
): Promise<PhiraUser | null> {
	const raw = await phiraGet<RawUser>(`/user/${id}`, {
		allow404: true,
		fetchFn,
	});
	return raw ? normUser(raw) : null;
}

export async function searchPhiraUsers(
	query: string,
	limit = 10,
	fetchFn?: FetchLike,
): Promise<PhiraUser[]> {
	const q = query.trim();
	if (!q) return [];
	const params = new URLSearchParams({
		search: q,
		page: "1",
		pageNum: String(Math.max(1, Math.min(20, limit))),
	});
	const raw = await phiraGet<{ count?: number; results?: RawUser[] }>(
		`/user?${params}`,
		{ fetchFn },
	);
	return (raw?.results ?? []).map(normUser);
}

export async function fetchPhiraPool(
	id: number,
	fetchFn?: FetchLike,
): Promise<PhiraRecordPool> {
	const raw = await phiraGet<RawPool>(`/record/get-pool/${id}`, {
		allow404: true,
		fetchFn,
	});
	if (!raw) return { rks: 0, best: [], recent: [] };
	return {
		rks: Number(raw.rks ?? 0),
		best: normPoolEntries(raw.bestPool),
		recent: normPoolEntries(raw.recentPool),
	};
}

function chunks<T>(items: T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size) {
		out.push(items.slice(i, i + size));
	}
	return out;
}

export async function fetchPhiraRecordsByIds(
	ids: number[],
	fetchFn?: FetchLike,
): Promise<PhiraRecord[]> {
	const unique = [
		...new Set(ids.filter((id) => Number.isInteger(id) && id > 0)),
	];
	if (!unique.length) return [];
	const groups = chunks(unique, BATCH_CHUNK);
	const pages = await Promise.all(
		groups.map((group) =>
			phiraGet<RawRecord[]>(`/record/multi-get?ids=${group.join(",")}`, {
				fetchFn,
			}),
		),
	);
	const out: PhiraRecord[] = [];
	for (const page of pages) {
		if (!Array.isArray(page)) continue;
		for (const item of page) out.push(normRecord(item));
	}
	return out;
}

export async function fetchPhiraPlayerRecords(
	playerId: number,
	fetchFn?: FetchLike,
): Promise<PhiraRecord[]> {
	const raw = await phiraGet<RawRecord[]>(`/record?player=${playerId}`, {
		allow404: true,
		fetchFn,
	});
	return Array.isArray(raw) ? raw.map(normRecord) : [];
}

export async function fetchPhiraPlayerChartRecords(
	playerId: number,
	chartId: number,
	fetchFn?: FetchLike,
): Promise<PhiraRecord[]> {
	const raw = await phiraGet<RawRecord[]>(
		`/record?player=${playerId}&chart=${chartId}`,
		{ allow404: true, fetchFn },
	);
	return Array.isArray(raw) ? raw.map(normRecord) : [];
}

export async function fetchPhiraChart(
	id: number,
	fetchFn?: FetchLike,
	r2?: PhiraR2Store,
): Promise<PhiraChart | null> {
	const useR2 = !fetchFn || Boolean(r2);
	if (useR2) {
		const cached = await readPhiraChartCache(id, r2);
		if (cached) return cached;
	}
	const raw = await phiraGet<RawChart>(`/chart/${id}`, {
		allow404: true,
		fetchFn,
	});
	if (!raw) return null;
	const chart = normChart(raw);
	if (useR2) void writePhiraChartCache(chart, r2);
	return chart;
}

export async function fetchPhiraChartsByIds(
	ids: number[],
	fetchFn?: FetchLike,
	r2?: PhiraR2Store,
	opts: { onChunkError?: (chunk: number[], err: unknown) => void } = {},
): Promise<PhiraChart[]> {
	const unique = [
		...new Set(ids.filter((id) => Number.isInteger(id) && id > 0)),
	];
	if (!unique.length) return [];

	const useR2 = !fetchFn || Boolean(r2);
	const found = new Map<number, PhiraChart>();
	const missing: number[] = [];

	if (useR2) {
		await poolAll(unique, 16, async (id) => {
			const cached = await readPhiraChartCache(id, r2);
			if (cached) found.set(id, cached);
			else missing.push(id);
		});
	} else {
		missing.push(...unique);
	}

	if (missing.length) {
		const groups = chunks(missing, BATCH_CHUNK);
		await poolAll(groups, 4, async (group) => {
			let lastErr: unknown;
			for (let attempt = 1; attempt <= 2; attempt++) {
				try {
					const page = await phiraGet<RawChart[]>(
						`/chart/multi-get?ids=${group.join(",")}`,
						{ fetchFn },
					);
					if (Array.isArray(page)) {
						for (const item of page) {
							const chart = normChart(item);
							found.set(chart.id, chart);
							if (useR2) void writePhiraChartCache(chart, r2);
						}
					}
					return;
				} catch (err) {
					lastErr = err;
					if (attempt < 2 && !fetchFn) {
						await delay(
							err instanceof PhiraApiError && err.code === "rate_limited"
								? 1_000
								: 350,
						);
					}
				}
			}
			logger.warn(
				`phira chart multi-get failed for ${group.length} charts: ${lastErr instanceof Error ? lastErr.message : lastErr}`,
			);
			opts.onChunkError?.(group, lastErr);
		});
	}

	const out: PhiraChart[] = [];
	for (const id of unique) {
		const chart = found.get(id);
		if (chart) out.push(chart);
	}
	return out;
}

export async function searchPhiraCharts(
	query: string,
	opts: {
		page?: number;
		pageNum?: number;
		type?: number;
		fetchFn?: FetchLike;
	} = {},
): Promise<{ count: number; results: PhiraChart[] }> {
	const q = query.trim();
	if (!q) return { count: 0, results: [] };
	const params = new URLSearchParams({
		search: q,
		page: String(opts.page ?? 1),
		pageNum: String(Math.max(1, Math.min(25, opts.pageNum ?? 15))),
		type: String(opts.type ?? -1),
	});
	const raw = await phiraGet<{ count?: number; results?: RawChart[] }>(
		`/chart?${params}`,
		{ fetchFn: opts.fetchFn },
	);
	return {
		count: Number(raw?.count ?? 0),
		results: (raw?.results ?? []).map(normChart),
	};
}

export async function fetchPhiraLeaderboard(
	chartId: number,
	fetchFn?: FetchLike,
): Promise<PhiraLdbItem[]> {
	const raw = await phiraGet<RawRecord[]>(
		`/record/list15/${chartId}?std=false`,
		{ allow404: true, fetchFn },
	);
	if (!Array.isArray(raw)) return [];
	return raw.map((item, idx) => ({
		...normRecord(item),
		rank: typeof item.rank === "number" ? item.rank : idx + 1,
	}));
}

export function computePhiraRev(input: {
	user: PhiraUser;
	pool: PhiraRecordPool;
	records: Record<string, PhiraRecord>;
	recentIds: number[];
}): string {
	const payload = {
		id: input.user.id,
		name: input.user.name,
		avatar: input.user.avatar,
		bio: input.user.bio,
		badges: input.user.badges,
		userRks: Math.round(input.user.rks * 1e6),
		poolRks: Math.round(input.pool.rks * 1e6),
		best: input.pool.best.map((e) => [
			e.record,
			e.chart,
			Math.round(e.rks * 1e6),
		]),
		recent: input.pool.recent.map((e) => [
			e.record,
			e.chart,
			Math.round(e.rks * 1e6),
		]),
		recentIds: input.recentIds,
		recCount: Object.keys(input.records).length,
	};
	return createHash("sha256")
		.update(JSON.stringify(payload))
		.digest("hex")
		.slice(0, 20);
}

/** Retains all pool + recent records plus the strongest historical best per chart up to MAX_STORED_CHARTS */
function pruneSnapshotMaps(
	records: Map<number, PhiraRecord>,
	charts: Map<number, PhiraChart>,
	pool: PhiraRecordPool,
	recentIds: number[],
): {
	records: Record<string, PhiraRecord>;
	charts: Record<string, PhiraChart>;
} {
	const mustKeepRecs = new Set<number>();
	const mustKeepCharts = new Set<number>();
	for (const e of [...pool.best, ...pool.recent]) {
		mustKeepRecs.add(e.record);
		mustKeepCharts.add(e.chart);
	}
	for (const id of recentIds) {
		mustKeepRecs.add(id);
		const rec = records.get(id);
		if (rec) mustKeepCharts.add(rec.chart);
	}

	// Best record per chart among remaining historical plays
	const bestExtraByChart = new Map<number, PhiraRecord>();
	for (const rec of records.values()) {
		if (mustKeepRecs.has(rec.id)) continue;
		const cur = bestExtraByChart.get(rec.chart);
		if (
			!cur ||
			rec.score > cur.score ||
			(rec.score === cur.score && rec.accuracy > cur.accuracy)
		) {
			bestExtraByChart.set(rec.chart, rec);
		}
	}

	const keepRecs = new Map<number, PhiraRecord>();
	for (const id of mustKeepRecs) {
		const rec = records.get(id);
		if (rec) keepRecs.set(id, rec);
	}

	const extraEntries = [...bestExtraByChart.entries()].sort(
		([ca, ra], [cb, rb]) => {
			const diffA = charts.get(ca)?.difficulty ?? 0;
			const diffB = charts.get(cb)?.difficulty ?? 0;
			const rksA = phiraRecordRks(phiraAccPercent(ra.accuracy), diffA);
			const rksB = phiraRecordRks(phiraAccPercent(rb.accuracy), diffB);
			if (rksB !== rksA) return rksB - rksA;
			return rb.score - ra.score;
		},
	);

	const keptCharts = new Set<number>(mustKeepCharts);
	for (const [chartId, rec] of extraEntries) {
		if (!keptCharts.has(chartId) && keptCharts.size >= MAX_STORED_CHARTS) {
			continue;
		}
		keptCharts.add(chartId);
		keepRecs.set(rec.id, rec);
	}

	const outRecords: Record<string, PhiraRecord> = {};
	for (const [id, rec] of keepRecs) {
		outRecords[String(id)] = rec;
	}
	const outCharts: Record<string, PhiraChart> = {};
	for (const id of keptCharts) {
		const chart = charts.get(id);
		if (chart) outCharts[String(id)] = chart;
	}
	return { records: outRecords, charts: outCharts };
}

/**
 * Fetches fresh Phira user profile, RKS pool (B20 + R10), latest 20 plays,
 * and all referenced records & chart metadata in two parallel round-trips.
 */
export async function syncPhiraPlayer(
	phiraId: number,
	opts: {
		prev?: PhiraSnapshot | null;
		fetchFn?: FetchLike;
		r2?: PhiraR2Store;
	} = {},
): Promise<{ snapshot: PhiraSnapshot; freshRecords: PhiraRecord[] }> {
	const fetchFn = opts.fetchFn;
	const r2 = opts.r2;
	const [user, pool, recentRecords] = await Promise.all([
		fetchPhiraUser(phiraId, fetchFn),
		fetchPhiraPool(phiraId, fetchFn).catch((err) => {
			if (err instanceof PhiraApiError && err.code === "not_found") {
				return { rks: 0, best: [], recent: [] } satisfies PhiraRecordPool;
			}
			throw err;
		}),
		fetchPhiraPlayerRecords(phiraId, fetchFn).catch((err) => {
			logger.warn(
				`phira recent records failed for #${phiraId}: ${err instanceof Error ? err.message : err}`,
			);
			return [] as PhiraRecord[];
		}),
	]);
	if (!user) {
		throw new PhiraApiError(
			"not_found",
			404,
			`Phira user #${phiraId} not found`,
		);
	}

	const recordMap = new Map<number, PhiraRecord>();
	if (opts.prev && opts.prev.user.id === phiraId) {
		for (const rec of Object.values(opts.prev.records)) {
			recordMap.set(rec.id, rec);
		}
	}
	for (const rec of recentRecords) {
		recordMap.set(rec.id, rec);
	}

	const recentIds = recentRecords.map((r) => r.id);
	const poolRecIds = [
		...pool.best.map((e) => e.record),
		...pool.recent.map((e) => e.record),
	];
	const missingRecIds = poolRecIds.filter((id) => !recordMap.has(id));

	const chartMap = new Map<number, PhiraChart>();
	if (opts.prev && opts.prev.user.id === phiraId) {
		for (const chart of Object.values(opts.prev.charts)) {
			chartMap.set(chart.id, chart);
		}
	}

	const activeChartIds = [
		...new Set<number>([
			...pool.best.map((e) => e.chart),
			...pool.recent.map((e) => e.chart),
			...recentRecords.map((r) => r.chart),
		]),
	].filter((id) => !chartMap.has(id));

	const [poolRecords, fetchedCharts] = await Promise.all([
		missingRecIds.length
			? fetchPhiraRecordsByIds(missingRecIds, fetchFn)
			: Promise.resolve([] as PhiraRecord[]),
		activeChartIds.length
			? fetchPhiraChartsByIds(activeChartIds, fetchFn, r2)
			: Promise.resolve([] as PhiraChart[]),
	]);

	for (const rec of poolRecords) {
		recordMap.set(rec.id, rec);
	}
	for (const chart of fetchedCharts) {
		chartMap.set(chart.id, chart);
	}

	// If any fetched pool record referenced a chart we didn't already fetch, fill it in
	const leftoverCharts = [...recordMap.values()]
		.map((r) => r.chart)
		.filter((id) => !chartMap.has(id));
	if (leftoverCharts.length) {
		const more = await fetchPhiraChartsByIds(leftoverCharts, fetchFn, r2).catch(
			() => [] as PhiraChart[],
		);
		for (const chart of more) chartMap.set(chart.id, chart);
	}

	// Prefer pool.rks if non-zero (exact B20+R10 average); fall back to user.rks
	const effectivePool: PhiraRecordPool = {
		rks: pool.rks > 0 ? pool.rks : user.rks,
		best: pool.best,
		recent: pool.recent,
	};
	const syncedUser: PhiraUser = {
		...user,
		rks: effectivePool.rks > 0 ? effectivePool.rks : user.rks,
	};

	const pruned = pruneSnapshotMaps(
		recordMap,
		chartMap,
		effectivePool,
		recentIds,
	);
	const rev = computePhiraRev({
		user: syncedUser,
		pool: effectivePool,
		records: pruned.records,
		recentIds,
	});

	const snapshot: PhiraSnapshot = {
		user: syncedUser,
		pool: effectivePool,
		records: pruned.records,
		charts: pruned.charts,
		recentIds,
		syncedAt: new Date().toISOString(),
		rev,
	};
	return { snapshot, freshRecords: recentRecords };
}
