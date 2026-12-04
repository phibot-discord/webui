import { createHash } from "node:crypto";
import type { PhiraRank } from "@/lib/phira-account";
import {
	parseCommunityRank,
	suonasiOfflineCoverPath,
} from "@/lib/phira-community";
import { kvKey } from "@/phi/lib/const";
import { cfFetch } from "./cf-fetch";
import { getDataHost } from "./data-host";
import type { KvStore } from "./kv";
import { logger } from "./logger";
import { PHIRA_R2_PREFIX } from "./phira-r2-cache";
import { poolAll } from "./pool";
import { putR2Object, type R2Stream, streamR2Object } from "./r2";
import {
	objectRequest,
	type R2Config,
	r2Config,
	r2WriteReady,
} from "./r2-base";
import {
	fetchSuonasiCatalog,
	fetchSuonasiOfflineChartMeta,
	fetchSuonasiOfflinePackBytes,
	SuonasiApiError,
	suonasiConfigured,
} from "./suonasi-api";

const LIST_MEM_TTL_MS = 5 * 60 * 1000;
const LIST_KV_TTL_MS = 10 * 60 * 1000;
const PACK_PTR_KV_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const HEAD_TIMEOUT_MS = 8_000;
const PUT_TIMEOUT_MS = 60_000;

export type SuonasiOfflinePackItem = {
	id: string;
	number: number;
	name: string;
	difficulty: number | null;
	badge: string;
	rank: PhiraRank;
	filename: string;
	size: number;
	hasCover: boolean;
	downloadPath: string;
	coverPath: string | null;
	updatedAt: string;
};

export type SuonasiOfflinePackList = {
	version: string;
	revision: number;
	charts: SuonasiOfflinePackItem[];
	fetchedAt: string;
};

type StoredPackPointer = {
	r2Key: string;
	filename: string;
	size: number;
	updatedAt: string;
};

export type OfflinePackR2Ops = {
	head: (key: string) => Promise<boolean>;
	put: (
		key: string,
		body: Buffer,
		contentType: string,
		contentDisposition: string,
	) => Promise<void>;
	publicUrl: (key: string) => string | undefined;
	writable: boolean;
};

let memList: { list: SuonasiOfflinePackList; expiresAt: number } | null = null;
let listInflight: Promise<SuonasiOfflinePackList> | null = null;
const mirrorInflight = new Map<
	string,
	Promise<{ filename: string; size: number; r2Key?: string; bytes?: Buffer }>
>();

export function resetSuonasiOfflinePacksForTest() {
	memList = null;
	listInflight = null;
	mirrorInflight.clear();
}

export function suonasiOfflineListKey(): string {
	return kvKey("suonasiOfflineList", "v1");
}

export function suonasiOfflinePackKey(id: string): string {
	return kvKey("suonasiOfflinePack", id);
}

export function suonasiOfflinePackR2Key(id: string, updatedAt: string): string {
	const safe = id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 48) || "chart";
	const hash = createHash("sha256")
		.update(`${id}|${updatedAt}`)
		.digest("hex")
		.slice(0, 16);
	return `${PHIRA_R2_PREFIX}/offline-packs/${safe}-${hash}.zip`;
}

function encodeKeyPath(key: string): string {
	return key.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
}

export function phiraCachePublicUrl(
	key: string,
	cfg: Pick<R2Config, "publicBase"> = r2Config(),
): string | undefined {
	if (!cfg.publicBase) return undefined;
	// `?v=1` hits Cache Rule 6 (1y edge TTL for 200; 4xx expires in 60s)
	return `${cfg.publicBase}/${encodeKeyPath(key)}?v=1`;
}

export function attachmentDisposition(filename: string): string {
	const clean = filename.replace(/[\r\n\0]/g, "").trim() || "offline-chart.zip";
	const ascii =
		clean.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "") ||
		"offline-chart.zip";
	return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean)}`;
}

async function resolveStore(explicit?: KvStore): Promise<KvStore | undefined> {
	if (explicit) return explicit;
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
		return raw ? (JSON.parse(raw) as T) : null;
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
	} catch {
		/* best-effort cache */
	}
}

async function defaultHeadR2(key: string, cfg = r2Config()): Promise<boolean> {
	if (cfg.publicBase) {
		const url = phiraCachePublicUrl(key, cfg);
		if (url) {
			try {
				const res = await cfFetch(url, {
					method: "HEAD",
					timeoutMs: HEAD_TIMEOUT_MS,
				});
				await res.body?.cancel().catch(() => undefined);
				if (res.ok) return true;
				if (res.status === 404) return false;
			} catch {
				/* fall back to private API HEAD */
			}
		}
	}
	if (!r2WriteReady(cfg)) return false;
	try {
		const req = objectRequest(cfg, "HEAD", key);
		const res = await cfFetch(req.url, {
			method: "HEAD",
			headers: req.headers,
			timeoutMs: HEAD_TIMEOUT_MS,
		});
		await res.body?.cancel().catch(() => undefined);
		return res.ok;
	} catch {
		return false;
	}
}

function defaultR2Ops(): OfflinePackR2Ops {
	const cfg = r2Config();
	return {
		writable: r2WriteReady(cfg),
		publicUrl: (key) => phiraCachePublicUrl(key, cfg),
		head: (key) => defaultHeadR2(key, cfg),
		put: (key, body, contentType, contentDisposition) =>
			putR2Object(key, body, contentType, {
				cfg,
				contentDisposition,
				timeoutMs: PUT_TIMEOUT_MS,
			}),
	};
}

export async function listSuonasiOfflinePacks(
	opts: {
		force?: boolean;
		store?: KvStore;
		fetchFn?: typeof fetch;
		env?: Record<string, string | undefined>;
	} = {},
): Promise<SuonasiOfflinePackList> {
	if (!suonasiConfigured(opts.env)) {
		return {
			version: "",
			revision: 0,
			charts: [],
			fetchedAt: new Date().toISOString(),
		};
	}

	const custom = Boolean(opts.store || opts.fetchFn || opts.env);
	const now = Date.now();
	if (!custom && !opts.force && memList && memList.expiresAt > now) {
		return memList.list;
	}

	const load = async (): Promise<SuonasiOfflinePackList> => {
		const store = await resolveStore(opts.store);
		const catalog = await fetchSuonasiCatalog({
			force: opts.force,
			fetchFn: opts.fetchFn,
			store: opts.store,
			env: opts.env,
		});

		if (!opts.force) {
			const cached = await readKvJson<SuonasiOfflinePackList>(
				store,
				suonasiOfflineListKey(),
			);
			if (
				cached &&
				cached.revision === catalog.revision &&
				Array.isArray(cached.charts)
			) {
				const age = now - (Date.parse(cached.fetchedAt) || 0);
				if (age < LIST_KV_TTL_MS) {
					if (!custom) {
						memList = {
							list: cached,
							expiresAt: now + Math.min(LIST_MEM_TTL_MS, LIST_KV_TTL_MS - age),
						};
					}
					return cached;
				}
			}
		}

		const candidates = catalog.charts.filter(
			(c) => c.isOffline && suonasiOfflineCoverPath(c.coverUrl) !== null,
		);
		const items: SuonasiOfflinePackItem[] = [];
		await poolAll(candidates, 6, async (chart) => {
			try {
				const meta = await fetchSuonasiOfflineChartMeta(chart.id, {
					fetchFn: opts.fetchFn,
					store: opts.store,
					env: opts.env,
				});
				if (!meta) return;
				items.push({
					id: meta.id,
					number: meta.number,
					name: meta.name,
					difficulty: meta.difficulty,
					badge: meta.badge.replace(/[\r\n]+/g, " ").trim(),
					rank: parseCommunityRank(meta.badge),
					filename: meta.filename,
					size: meta.size,
					hasCover: meta.coverPath !== null,
					downloadPath: meta.downloadPath,
					coverPath: meta.coverPath,
					updatedAt: meta.updatedAt || chart.updatedAt,
				});
			} catch (err) {
				logger.warn(
					`suonasi offline meta failed for ${chart.id}: ${err instanceof Error ? err.message : err}`,
				);
			}
		});

		items.sort(
			(a, b) =>
				(b.difficulty ?? -1) - (a.difficulty ?? -1) ||
				b.number - a.number ||
				a.name.localeCompare(b.name),
		);

		const list: SuonasiOfflinePackList = {
			version: catalog.version,
			revision: catalog.revision,
			charts: items,
			fetchedAt: new Date().toISOString(),
		};
		if (!custom) {
			memList = { list, expiresAt: Date.now() + LIST_MEM_TTL_MS };
		}
		await writeKvJson(store, suonasiOfflineListKey(), list, LIST_KV_TTL_MS);
		return list;
	};

	if (custom) return load();
	if (!listInflight) {
		listInflight = load().finally(() => {
			listInflight = null;
		});
	}
	return listInflight;
}

export type ResolvedOfflinePack =
	| {
			ok: true;
			filename: string;
			size: number;
			r2Key?: string;
			url?: string;
			bytes?: Buffer;
	  }
	| {
			ok: false;
			error: "not_found" | "not_configured" | "unavailable";
			status: number;
	  };

export async function resolveSuonasiOfflinePack(
	id: string,
	opts: {
		store?: KvStore;
		r2?: OfflinePackR2Ops;
		fetchFn?: typeof fetch;
		env?: Record<string, string | undefined>;
	} = {},
): Promise<ResolvedOfflinePack> {
	const cleanId = id.trim();
	if (!cleanId || cleanId.length > 64) {
		return { ok: false, error: "not_found", status: 404 };
	}
	if (!suonasiConfigured(opts.env)) {
		return { ok: false, error: "not_configured", status: 503 };
	}

	let list: SuonasiOfflinePackList;
	try {
		list = await listSuonasiOfflinePacks({
			store: opts.store,
			fetchFn: opts.fetchFn,
			env: opts.env,
		});
	} catch (err) {
		if (err instanceof SuonasiApiError && err.code === "not_configured") {
			return { ok: false, error: "not_configured", status: 503 };
		}
		return { ok: false, error: "unavailable", status: 502 };
	}

	const item = list.charts.find((c) => c.id === cleanId);
	if (!item) {
		return { ok: false, error: "not_found", status: 404 };
	}

	const r2 = opts.r2 ?? defaultR2Ops();
	const r2Key = suonasiOfflinePackR2Key(item.id, item.updatedAt);
	const store = await resolveStore(opts.store);
	const ptrKey = suonasiOfflinePackKey(item.id);

	// 1. Fast path: KV pointer confirms this exact version is already mirrored in R2
	const ptr = await readKvJson<StoredPackPointer>(store, ptrKey);
	if (ptr && ptr.r2Key === r2Key) {
		return {
			ok: true,
			filename: ptr.filename || item.filename,
			size: ptr.size || item.size,
			r2Key,
			url: r2.publicUrl(r2Key),
		};
	}

	// 2. Check R2 HEAD before pulling bytes from Suonasi again
	if (await r2.head(r2Key)) {
		const nextPtr: StoredPackPointer = {
			r2Key,
			filename: item.filename,
			size: item.size,
			updatedAt: item.updatedAt,
		};
		await writeKvJson(store, ptrKey, nextPtr, PACK_PTR_KV_TTL_MS);
		return {
			ok: true,
			filename: item.filename,
			size: item.size,
			r2Key,
			url: r2.publicUrl(r2Key),
		};
	}

	// 3. Cold miss: fetch ZIP from Suonasi and mirror permanently to R2 (deduplicated)
	const custom = Boolean(opts.store || opts.r2 || opts.fetchFn || opts.env);
	const mirror = async () => {
		const bytes = await fetchSuonasiOfflinePackBytes(item.downloadPath, {
			fetchFn: opts.fetchFn,
			store: opts.store,
			env: opts.env,
		});
		if (!bytes) return null;
		const size = bytes.byteLength;
		if (r2.writable) {
			await r2.put(
				r2Key,
				bytes,
				"application/zip",
				attachmentDisposition(item.filename),
			);
			const nextPtr: StoredPackPointer = {
				r2Key,
				filename: item.filename,
				size,
				updatedAt: item.updatedAt,
			};
			await writeKvJson(store, ptrKey, nextPtr, PACK_PTR_KV_TTL_MS);
			return { filename: item.filename, size, r2Key };
		}
		return { filename: item.filename, size, bytes };
	};

	try {
		let mirrored: {
			filename: string;
			size: number;
			r2Key?: string;
			bytes?: Buffer;
		} | null;
		if (custom) {
			mirrored = await mirror();
		} else {
			let job = mirrorInflight.get(r2Key);
			if (!job) {
				job = (async () => {
					const got = await mirror();
					if (!got) throw new Error("missing_pack");
					return got;
				})().finally(() => mirrorInflight.delete(r2Key));
				mirrorInflight.set(r2Key, job);
			}
			mirrored = await job;
		}
		if (!mirrored) {
			return { ok: false, error: "not_found", status: 404 };
		}
		return {
			ok: true,
			filename: mirrored.filename,
			size: mirrored.size,
			r2Key: mirrored.r2Key,
			url: mirrored.r2Key ? r2.publicUrl(mirrored.r2Key) : undefined,
			bytes: mirrored.bytes,
		};
	} catch (err) {
		if (err instanceof Error && err.message === "missing_pack") {
			return { ok: false, error: "not_found", status: 404 };
		}
		logger.warn(
			`suonasi offline pack mirror failed for ${item.id}: ${err instanceof Error ? err.message : err}`,
		);
		return { ok: false, error: "unavailable", status: 502 };
	}
}

export async function streamSuonasiOfflinePack(id: string): Promise<
	| ({ ok: true; filename: string } & R2Stream)
	| {
			ok: false;
			error: "not_found" | "not_configured" | "unavailable";
			status: number;
	  }
> {
	const resolved = await resolveSuonasiOfflinePack(id);
	if (!resolved.ok) return resolved;
	if (resolved.r2Key) {
		const stream = await streamR2Object(resolved.r2Key);
		if (stream) {
			return { ok: true, filename: resolved.filename, ...stream };
		}
	}
	if (resolved.bytes) {
		const bytes = resolved.bytes;
		const body = new ReadableStream<Uint8Array>({
			start(controller) {
				controller.enqueue(new Uint8Array(bytes));
				controller.close();
			},
		});
		return {
			ok: true,
			filename: resolved.filename,
			body,
			length: bytes.byteLength,
		};
	}
	return { ok: false, error: "unavailable", status: 502 };
}
