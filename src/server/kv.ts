import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PHI_SYNC_ORIGIN } from "@/phi/lib/const";
import { evictOldest } from "@/phi/lib/lru";
import { cfFail, cfFetch } from "./cf-fetch";
import { logger } from "./logger";
import type { Kv, KvMeta } from "./sdk";

type KvSetOptions = {
	ttlMs?: number;
	nx?: boolean;
	background?: boolean;
	meta?: KvMeta;
};
type Envelope = { d: string; e?: number };

export type KvConfig = {
	accountId: string;
	namespaceId: string;
	apiToken: string;
};

export type KvStore = {
	get: (key: string) => Promise<string | null>;
	set: (
		key: string,
		value: unknown,
		options?: KvSetOptions,
	) => Promise<string | null>;
	del: (...keys: Array<string | string[]>) => Promise<number>;
	ttlMs: (key: string) => Promise<number>;
	pointed: (key: string) => Promise<boolean>;
};

export type KvBundle = {
	store: KvStore;
	db: Kv;
};

const CF_MIN_TTL_SEC = 60;
const LIST_MAX_PAGES = 200;

function asString(value: unknown): string {
	return typeof value === "string" ? value : JSON.stringify(value);
}

function parseEnvelope(raw: string): Envelope {
	if (raw.startsWith("{")) {
		try {
			const parsed = JSON.parse(raw) as { d?: unknown; e?: unknown };
			if (typeof parsed.d === "string") {
				return {
					d: parsed.d,
					e: typeof parsed.e === "number" ? parsed.e : undefined,
				};
			}
		} catch {}
	}
	return { d: raw };
}

function encodeEnvelope(env: Envelope): string {
	return JSON.stringify(env);
}

function alive(env: Envelope | undefined, now = Date.now()): env is Envelope {
	if (!env) return false;
	return env.e == null || env.e > now;
}

function remainingMs(env: Envelope | undefined, now = Date.now()): number {
	if (!env) return -2;
	if (env.e == null) return -1;
	const n = env.e - now;
	return n > 0 ? n : -2;
}

type KvListItem = { name: string; metadata?: unknown };

export type RemoteKv = {
	label: string;
	getRaw: (key: string) => Promise<string | undefined>;
	mgetRaw?: (
		keys: string[],
		cacheTtlSec?: number,
	) => Promise<Map<string, string | undefined>>;
	putRaw: (
		key: string,
		value: string,
		ttlSec?: number,
		opts?: { background?: boolean; metadata?: string },
	) => Promise<void>;
	delRaw: (key: string) => Promise<void>;
	listRaw: (prefix: string) => Promise<KvListItem[]>;
};

const TOKEN_KEY_KINDS = new Set([
	"save",
	"history",
	"tokenUser",
	"banSessionToken",
]);

export function kvKeyLabel(key: string): string {
	const parts = key.split(":");
	const last = parts.pop() ?? "";
	const kind = parts[parts.length - 1];
	if (!kind || !TOKEN_KEY_KINDS.has(kind)) return key;
	return `${parts.join(":")}:${last.slice(0, 4)}…`;
}

function multipart(fields: Record<string, string>) {
	const boundary = `phi${crypto.randomUUID().replaceAll("-", "")}`;
	const body = Object.entries(fields)
		.map(
			([name, value]) =>
				`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
		)
		.join("");
	return {
		type: `multipart/form-data; boundary=${boundary}`,
		body: `${body}--${boundary}--\r\n`,
	};
}

function restRemote(cfg: KvConfig): RemoteKv {
	const accountId = cfg.accountId.trim();
	const namespaceId = cfg.namespaceId.trim();
	const apiToken = cfg.apiToken.trim();
	if (!accountId || !namespaceId || !apiToken) {
		throw new Error(
			"Cloudflare KV is not configured. Set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_KV_NAMESPACE_ID, and CLOUDFLARE_API_TOKEN.",
		);
	}
	const base = `https://api.cloudflare.com/client/v4/accounts/${accountId}/storage/kv/namespaces/${namespaceId}`;
	const headers = { Authorization: `Bearer ${apiToken}` };

	return {
		label: namespaceId,
		getRaw: async (key) => {
			const res = await cfFetch(`${base}/values/${encodeURIComponent(key)}`, {
				headers,
			});
			if (res.status === 404) return undefined;
			if (!res.ok) await cfFail(res, `KV GET ${kvKeyLabel(key)}`);
			return (await res.text()) || undefined;
		},
		putRaw: async (key, value, ttlSec, opts) => {
			const url = ttlSec
				? `${base}/values/${encodeURIComponent(key)}?expiration_ttl=${ttlSec}`
				: `${base}/values/${encodeURIComponent(key)}`;
			const form =
				opts?.metadata != null
					? multipart({ value, metadata: opts.metadata })
					: undefined;
			const res = await cfFetch(url, {
				method: "PUT",
				headers: {
					...headers,
					"Content-Type": form?.type ?? "text/plain; charset=utf-8",
				},
				body: form?.body ?? value,
				background: opts?.background,
			});
			if (!res.ok) await cfFail(res, `KV PUT ${kvKeyLabel(key)}`);
		},
		delRaw: async (key) => {
			const res = await cfFetch(`${base}/values/${encodeURIComponent(key)}`, {
				method: "DELETE",
				headers,
			});
			if (!res.ok && res.status !== 404)
				await cfFail(res, `KV DELETE ${kvKeyLabel(key)}`);
		},
		listRaw: async (prefix) => {
			const items: KvListItem[] = [];
			let cursor = "";
			for (let page = 0; page < LIST_MAX_PAGES; page++) {
				const params = new URLSearchParams({ limit: "1000" });
				if (prefix) params.set("prefix", prefix);
				if (cursor) params.set("cursor", cursor);
				const res = await cfFetch(`${base}/keys?${params}`, { headers });
				if (!res.ok) await cfFail(res, "KV LIST");
				const body = (await res.json()) as {
					success?: boolean;
					result?: KvListItem[];
					result_info?: { cursor?: string };
				};
				if (!body.success) throw new Error("KV LIST failed");
				for (const item of body.result || []) {
					items.push({ name: item.name, metadata: item.metadata });
				}
				const next = body.result_info?.cursor;
				if (!next || next === cursor) break;
				cursor = next;
			}
			return items;
		},
	};
}

type OverlayEntry = { env: Envelope; at: number; write: boolean };

const OVERLAY_MAX = 1_000;
const OVERLAY_MAX_AGE_MS = 60_000;
const OVERLAY_WRITE_MS = 5_000;
const MISS_TTL_MS = 3_000;
const BAN_MISS_TTL_MS = 60_000;
const BAN_KEY = /:banSessionToken:/;
const MISS_MAX = 2_000;

export type FreshPointer = { nonce: string; at: number };

export type FreshHooks = {
	lookup: (digest: string) => Promise<FreshPointer[]>;
	nonce: () => Promise<string | undefined>;
	record: (digest: string, nonce: string, at: number) => Promise<void>;
};

export const FRESH_KINDS: ReadonlySet<string> = new Set([
	"userToken",
	"save",
	"notes",
	"hisb30",
	"history",
	"manualSave",
	"webShare",
	"webShareUser",
	"guessRun",
	"tokenUser",
	"webCompare",
	"webPracticeList",
	"webTapLink",
	"webDiscordTap",
	"webMigrate",
	"webMigrateDone",
	"webMigrateUndo",
	"webMigrateQr",
	"webMigrateLock",
	"webMigrateQrLock",
	"webQr",
	"qrbind",
	"webQrLock",
	"webTapLogin",
	"webTapLoginLock",
	"webRefresh",
	"webCardBust",
	"webCardEpoch",
	"webSaveLeft",
	"phiraBind",
	"phiraSnapshot",
	"phiraHistory",
	"phiraRefresh",
	"phiraCardBust",
	"phiraCardEpoch",
	"phiraCommunitySnapshot",
	"phiraCommunityManual",
	"phiraCommunityRefresh",
	"phiraCommunityCardBust",
	"phiraCommunityCardEpoch",
]);
export const LAGGING_KINDS: ReadonlySet<string> = new Set([
	"webCard",
	"infoFile",
	"webDiscordAvatar",
	"webAvatarImage",
	"lb",
	"guessEntry",
	"banSessionToken",
	"suonasiBotToken",
	"suonasiCatalog",
	"suonasiOfflineList",
	"suonasiOfflinePack",
	"userApiId",
	"fresh",
]);
const EDGE_CACHE_TTL_BY_KIND: Readonly<Record<string, number>> = {
	infoFile: 300,
	suonasiCatalog: 300,
	suonasiOfflineList: 300,
	suonasiOfflinePack: 300,
	lb: 300,
	webDiscordAvatar: 300,
	webAvatarImage: 300,
};
const MGET_MAX_KEYS = 32;

function edgeCacheTtlSec(key: string): number | undefined {
	return EDGE_CACHE_TTL_BY_KIND[key.split(":", 2)[1] ?? ""];
}
const FRESH_COPY_TTL_SEC = 120;
const FRESH_CHANGES_MAX = 2_000;

type FreshCopy = { k: string; w: number; d?: string; e?: number; x?: 1 };

export function isFreshKey(key: string): boolean {
	return FRESH_KINDS.has(key.split(":", 2)[1] ?? "");
}

export function freshDigest(key: string): string {
	return createHash("sha256").update(key).digest("base64url").slice(0, 22);
}

export function freshCopyKey(key: string, nonce: string): string {
	return `${key.split(":", 1)[0]}:fresh:${nonce}:${freshDigest(key)}`;
}

function localDataMode(): boolean {
	return (
		process.env.PHI_LOCAL_DATA === "1" && process.env.NODE_ENV !== "production"
	);
}

function localRemote(): RemoteKv {
	const mem = new Map<string, string>();
	const meta = new Map<string, unknown>();
	const uid = process.env.PHI_LOCAL_UID?.trim() || "local-dev";
	const token = "localdevtoken000000000000";
	const savePath = process.env.PHI_LOCAL_SAVE?.trim() || "data/raw-save.json";
	try {
		mem.set(
			`phi:save:${token}`,
			readFileSync(/*turbopackIgnore: true*/ savePath, "utf8"),
		);
		mem.set(`phi:userToken:${uid}`, token);
	} catch (err) {
		logger.warn(
			`local kv: no save at ${savePath} (${err instanceof Error ? err.message : err})`,
		);
	}
	const historyPath = process.env.PHI_LOCAL_HISTORY?.trim();
	if (historyPath) {
		try {
			mem.set(
				`phi:history:${token}`,
				readFileSync(/*turbopackIgnore: true*/ historyPath, "utf8"),
			);
		} catch (err) {
			logger.warn(
				`local kv: no history at ${historyPath} (${err instanceof Error ? err.message : err})`,
			);
		}
	}
	return {
		label: "local",
		getRaw: async (key) => mem.get(key),
		putRaw: async (key, value, _ttlSec, opts) => {
			mem.set(key, value);
			if (opts?.metadata != null) meta.set(key, JSON.parse(opts.metadata));
			else meta.delete(key);
		},
		delRaw: async (key) => {
			mem.delete(key);
			meta.delete(key);
		},
		listRaw: async (prefix) =>
			[...mem.keys()]
				.filter((k) => k.startsWith(prefix))
				.map((name) => ({ name, metadata: meta.get(name) })),
	};
}

const DEFAULT_KV_PROXY_URL = PHI_SYNC_ORIGIN;
const KV_PROXY_MARKER = "x-phi-kv";
const KV_PROXY_PAUSE_MS = 60_000;
const KV_PROXY_UNDEPLOYED_MS = 5 * 60_000;

export type KvProxyConfig = { base: string; key: string };

export function kvProxyConfig(
	env: Record<string, string | undefined> = process.env,
): KvProxyConfig | undefined {
	const raw = env.PHI_KV_PROXY_URL?.trim() ?? "";
	if (raw === "off" || raw === "none") return undefined;
	const key = env.PHI_KV_PROXY_KEY?.trim() || env.PHI_PROXY_KEY?.trim() || "";
	if (!key) return undefined;
	const base = (raw || DEFAULT_KV_PROXY_URL).replace(/\/+$/, "");
	return { base, key };
}

class KvProxySkip extends Error {
	pauseMs: number;
	constructor(message: string, pauseMs: number) {
		super(message);
		this.pauseMs = pauseMs;
	}
}

class KvProxyClientError extends Error {}

export function workerKvRemote(
	proxy: KvProxyConfig,
	fallback: RemoteKv,
): RemoteKv {
	const authHeaders = { "x-phi-proxy-key": proxy.key };
	let pausedUntil = 0;

	const run = async <T>(
		op: string,
		call: () => Promise<T>,
		onFallback: () => Promise<T>,
	): Promise<T> => {
		if (Date.now() < pausedUntil) return onFallback();
		try {
			return await call();
		} catch (err) {
			if (err instanceof KvProxyClientError) throw err;
			const pauseMs =
				err instanceof KvProxySkip ? err.pauseMs : KV_PROXY_PAUSE_MS;
			if (Date.now() >= pausedUntil) {
				logger.warn(
					`kv proxy paused ${Math.round(pauseMs / 1000)}s (${op}): ${err instanceof Error ? err.message : err}`,
				);
			}
			pausedUntil = Date.now() + pauseMs;
			return onFallback();
		}
	};

	const checkResponse = (
		res: { status: number; headers: { get: (name: string) => string | null } },
		op: string,
	) => {
		if (res.headers.get("x-phi-blocked") === "1") {
			throw new KvProxySkip(`${op} blocked (${res.status})`, KV_PROXY_PAUSE_MS);
		}
		if (res.headers.get(KV_PROXY_MARKER) !== "1") {
			throw new KvProxySkip(
				`${op} missing ${KV_PROXY_MARKER} (${res.status})`,
				KV_PROXY_UNDEPLOYED_MS,
			);
		}
		if (res.status >= 500 || res.status === 401 || res.status === 403) {
			throw new KvProxySkip(`${op} ${res.status}`, KV_PROXY_PAUSE_MS);
		}
	};

	const failStatus = async (
		res: Parameters<typeof cfFail>[0],
		label: string,
	): Promise<never> => {
		const text = await res.text().catch(() => "");
		const msg = `${label} failed: ${res.status} ${text}`.slice(0, 500);
		if (res.status >= 400 && res.status < 500 && res.status !== 429) {
			throw new KvProxyClientError(msg);
		}
		throw new Error(msg);
	};

	return {
		label: `${fallback.label} (worker)`,
		getRaw: (key) =>
			run(
				`GET ${kvKeyLabel(key)}`,
				async () => {
					const params = new URLSearchParams({ k: key });
					const ttl = edgeCacheTtlSec(key);
					if (ttl) params.set("cacheTtl", String(ttl));
					const res = await cfFetch(`${proxy.base}/kv/get?${params}`, {
						headers: authHeaders,
						timeoutMs: 4_000,
					});
					checkResponse(res, "GET");
					if (res.status === 404) return undefined;
					if (!res.ok) await failStatus(res, `KV proxy GET ${kvKeyLabel(key)}`);
					return (await res.text()) || undefined;
				},
				() => fallback.getRaw(key),
			),
		mgetRaw: (keys, cacheTtlSec) =>
			run(
				`MGET (${keys.length})`,
				async () => {
					const out = new Map<string, string | undefined>();
					for (let i = 0; i < keys.length; i += MGET_MAX_KEYS) {
						const chunk = keys.slice(i, i + MGET_MAX_KEYS);
						const res = await cfFetch(`${proxy.base}/kv/mget`, {
							method: "POST",
							headers: {
								...authHeaders,
								"Content-Type": "application/json",
							},
							body: JSON.stringify(
								cacheTtlSec
									? { keys: chunk, cacheTtl: cacheTtlSec }
									: { keys: chunk },
							),
							timeoutMs: 5_000,
						});
						checkResponse(res, "MGET");
						if (!res.ok) await failStatus(res, "KV proxy MGET");
						const body = (await res.json()) as {
							values?: Record<string, string | null>;
						};
						const vals = body?.values ?? {};
						for (const k of chunk) {
							const v = vals[k];
							out.set(k, typeof v === "string" && v ? v : undefined);
						}
					}
					return out;
				},
				async () => {
					const entries = await Promise.all(
						keys.map(async (k) => [k, await fallback.getRaw(k)] as const),
					);
					return new Map(entries);
				},
			),
		putRaw: (key, value, ttlSec, opts) =>
			run(
				`PUT ${kvKeyLabel(key)}`,
				async () => {
					const params = new URLSearchParams({ k: key });
					if (ttlSec) params.set("ttl", String(ttlSec));
					const headers: Record<string, string> = {
						...authHeaders,
						"Content-Type": "text/plain; charset=utf-8",
					};
					if (opts?.metadata != null) {
						headers["x-kv-meta"] = Buffer.from(opts.metadata, "utf8").toString(
							"base64url",
						);
					}
					const res = await cfFetch(`${proxy.base}/kv/put?${params}`, {
						method: "PUT",
						headers,
						body: value,
						background: opts?.background,
						timeoutMs: 5_000,
					});
					checkResponse(res, "PUT");
					if (!res.ok) await failStatus(res, `KV proxy PUT ${kvKeyLabel(key)}`);
				},
				() => fallback.putRaw(key, value, ttlSec, opts),
			),
		delRaw: (key) =>
			run(
				`DELETE ${kvKeyLabel(key)}`,
				async () => {
					const res = await cfFetch(
						`${proxy.base}/kv/del?k=${encodeURIComponent(key)}`,
						{ method: "DELETE", headers: authHeaders, timeoutMs: 4_000 },
					);
					checkResponse(res, "DELETE");
					if (!res.ok)
						await failStatus(res, `KV proxy DELETE ${kvKeyLabel(key)}`);
				},
				() => fallback.delRaw(key),
			),
		listRaw: (prefix) =>
			run(
				"LIST",
				async () => {
					const items: KvListItem[] = [];
					let cursor = "";
					for (let page = 0; page < LIST_MAX_PAGES; page++) {
						const params = new URLSearchParams();
						if (prefix) params.set("prefix", prefix);
						if (cursor) params.set("cursor", cursor);
						const res = await cfFetch(`${proxy.base}/kv/list?${params}`, {
							headers: authHeaders,
							timeoutMs: 6_000,
						});
						checkResponse(res, "LIST");
						if (!res.ok) await failStatus(res, "KV proxy LIST");
						const body = (await res.json()) as {
							keys?: KvListItem[];
							cursor?: string;
						};
						for (const item of body.keys || []) {
							items.push({ name: item.name, metadata: item.metadata });
						}
						if (!body.cursor || body.cursor === cursor) break;
						cursor = body.cursor;
					}
					return items;
				},
				() => fallback.listRaw(prefix),
			),
	};
}

function defaultRemote(cfg: KvConfig): RemoteKv {
	const rest = restRemote(cfg);
	const proxy = kvProxyConfig();
	return proxy ? workerKvRemote(proxy, rest) : rest;
}

export async function connectKv(
	cfg: KvConfig,
	remote: (cfg: KvConfig) => RemoteKv = defaultRemote,
	fresh?: FreshHooks,
): Promise<KvBundle> {
	if (localDataMode()) {
		logger.warn("kv: PHI_LOCAL_DATA=1, using the in-memory dev store");
		return createKv(localRemote(), fresh);
	}
	return createKv(remote(cfg), fresh);
}

export function createKv(
	remote: RemoteKv,
	fresh?: FreshHooks,
): KvBundle & { label: string } {
	const overlay = new Map<string, OverlayEntry>();
	const knownMissing = new Map<string, number>();
	const writeTail = new Map<string, Promise<unknown>>();
	const readInflight = new Map<string, Promise<Envelope | undefined>>();
	const deletedMidRead = new Set<string>();
	const changedAt = new Map<string, number>();

	const missFresh = (key: string) => {
		const until = knownMissing.get(key);
		if (until == null) return false;
		if (until > Date.now()) return true;
		knownMissing.delete(key);
		return false;
	};
	const markMiss = (key: string) => {
		if (/:userToken:|:save:/.test(key)) return;
		knownMissing.delete(key);
		knownMissing.set(
			key,
			Date.now() + (BAN_KEY.test(key) ? BAN_MISS_TTL_MS : MISS_TTL_MS),
		);
		evictOldest(knownMissing, MISS_MAX);
	};
	const clearMiss = (key: string) => {
		knownMissing.delete(key);
	};
	const remember = (key: string, env: Envelope, write: boolean) => {
		overlay.delete(key);
		overlay.set(key, { env, at: Date.now(), write });
		evictOldest(overlay, OVERLAY_MAX);
	};
	const rememberWrite = (key: string, env: Envelope) => {
		remember(key, env, true);
		clearMiss(key);
	};
	const forget = (key: string) => {
		overlay.delete(key);
	};
	const overlayFresh = (key: string, entry: OverlayEntry, now: number) => {
		if (!alive(entry.env, now)) return false;
		const age = now - entry.at;
		if (entry.write && age < OVERLAY_WRITE_MS) return true;
		return !isFreshKey(key) && age < OVERLAY_MAX_AGE_MS;
	};

	const freshOn = (key: string) => fresh != null && isFreshKey(key);
	const noteChange = (key: string): number | undefined => {
		const prior = changedAt.get(key);
		changedAt.delete(key);
		changedAt.set(key, Date.now());
		evictOldest(changedAt, FRESH_CHANGES_MAX);
		return prior;
	};
	const undoChange = (key: string, prior: number | undefined) => {
		if (prior == null) changedAt.delete(key);
		else changedAt.set(key, prior);
	};
	const freshNonce = async (key: string): Promise<string | undefined> => {
		if (!fresh || !isFreshKey(key)) return undefined;
		try {
			return await fresh.nonce();
		} catch {
			return undefined;
		}
	};
	const putCopy = async (
		key: string,
		nonce: string,
		copy: FreshCopy,
		background?: boolean,
	): Promise<boolean> => {
		try {
			await remote.putRaw(
				freshCopyKey(key, nonce),
				JSON.stringify(copy),
				FRESH_COPY_TTL_SEC,
				{ background },
			);
			return true;
		} catch (err) {
			logger.warn(
				`kv fresh copy of ${kvKeyLabel(key)} not written: ${err instanceof Error ? err.message : err}`,
			);
			return false;
		}
	};
	const copyInflight = new Map<
		string,
		Promise<{ env?: Envelope; w: number } | undefined>
	>();
	const ownNonce = new Map<string, string>();
	const recordCopy = async (
		key: string,
		nonce: string,
		copy: Promise<boolean> | undefined,
		at: number,
	) => {
		if (!fresh || !copy || !(await copy)) return;
		ownNonce.delete(key);
		ownNonce.set(key, nonce);
		evictOldest(ownNonce, FRESH_CHANGES_MAX);
		try {
			await fresh.record(freshDigest(key), nonce, at);
		} catch {
			return;
		}
	};
	const readCopy = async (
		key: string,
		nonce: string,
	): Promise<{ env?: Envelope; w: number } | undefined> => {
		const ck = `${key}\0${nonce}`;
		const pending = copyInflight.get(ck);
		if (pending) return pending;
		const job = (async (): Promise<
			{ env?: Envelope; w: number } | undefined
		> => {
			let raw: string | undefined;
			try {
				raw = await remote.getRaw(freshCopyKey(key, nonce));
			} catch (err) {
				logger.warn(
					`kv fresh copy of ${kvKeyLabel(key)} not read: ${err instanceof Error ? err.message : err}`,
				);
				return undefined;
			}
			if (!raw) return undefined;
			let copy: FreshCopy;
			try {
				copy = JSON.parse(raw) as FreshCopy;
			} catch {
				return undefined;
			}
			if (copy?.k !== key || typeof copy.w !== "number") return undefined;
			if (copy.x === 1) return { w: copy.w };
			if (typeof copy.d !== "string") return undefined;
			const envl: Envelope = {
				d: copy.d,
				e: typeof copy.e === "number" ? copy.e : undefined,
			};
			return alive(envl) ? { env: envl, w: copy.w } : { w: copy.w };
		})().finally(() => copyInflight.delete(ck));
		copyInflight.set(ck, job);
		return job;
	};
	const freshPick = async (key: string): Promise<FreshPointer | undefined> => {
		if (!fresh || !isFreshKey(key)) return undefined;
		let found: FreshPointer[];
		try {
			found = await fresh.lookup(freshDigest(key));
		} catch {
			return undefined;
		}
		const own = changedAt.get(key) ?? Number.NEGATIVE_INFINITY;
		const mine = ownNonce.get(key);
		return found
			.filter((p) => p.at > own || (p.at === own && p.nonce !== mine))
			.sort((a, b) => b.at - a.at)[0];
	};

	const enqueue = <T>(key: string, fn: () => Promise<T>): Promise<T> => {
		const prev = writeTail.get(key) ?? Promise.resolve();
		const next = prev.then(fn, fn);
		const tail: Promise<unknown> = next.then(
			() => undefined,
			() => undefined,
		);
		writeTail.set(key, tail);
		void tail.then(() => {
			if (writeTail.get(key) === tail) writeTail.delete(key);
		});
		return next;
	};

	const putRemote = async (
		key: string,
		envl: Envelope,
		opts?: { background?: boolean; meta?: KvMeta },
	) => {
		const ttlSec =
			envl.e != null
				? Math.max(CF_MIN_TTL_SEC, Math.ceil((envl.e - Date.now()) / 1000))
				: undefined;
		await remote.putRaw(key, encodeEnvelope(envl), ttlSec, {
			background: opts?.background,
			...(opts?.meta ? { metadata: JSON.stringify(opts.meta) } : {}),
		});
	};

	type BatchEntry = {
		key: string;
		ttl?: number;
		resolve: (val: string | undefined) => void;
		reject: (err: unknown) => void;
	};
	let batchQueue: BatchEntry[] = [];
	let batchScheduled = false;

	const flushBatch = () => {
		batchScheduled = false;
		const items = batchQueue;
		batchQueue = [];
		const mget = remote.mgetRaw;
		if (!mget || items.length <= 1) {
			for (const item of items) {
				remote.getRaw(item.key).then(item.resolve, item.reject);
			}
			return;
		}
		const groups = new Map<number, BatchEntry[]>();
		for (const item of items) {
			const bucket = item.ttl ?? 0;
			const list = groups.get(bucket);
			if (list) list.push(item);
			else groups.set(bucket, [item]);
		}
		for (const [ttl, group] of groups) {
			if (group.length === 1) {
				const only = group[0]!;
				remote.getRaw(only.key).then(only.resolve, only.reject);
				continue;
			}
			const keys = group.map((g) => g.key);
			mget(keys, ttl || undefined).then(
				(map) => {
					for (const item of group) item.resolve(map.get(item.key));
				},
				(err) => {
					for (const item of group) item.reject(err);
				},
			);
		}
	};

	const fetchRaw = (key: string): Promise<string | undefined> => {
		if (!remote.mgetRaw) return remote.getRaw(key);
		return new Promise((resolve, reject) => {
			batchQueue.push({ key, ttl: edgeCacheTtlSec(key), resolve, reject });
			if (!batchScheduled) {
				batchScheduled = true;
				queueMicrotask(flushBatch);
			}
		});
	};

	const getRemote = async (key: string): Promise<Envelope | undefined> => {
		const pending = readInflight.get(key);
		if (pending) return pending;
		const job = (async () => {
			const startedAt = Date.now();
			const raw = await fetchRaw(key);
			const newer = overlay.get(key);
			if (newer?.write && newer.at >= startedAt && alive(newer.env))
				return newer.env;
			if (deletedMidRead.has(key)) return undefined;
			if (!raw) return undefined;
			const envl = parseEnvelope(raw);
			if (!alive(envl)) {
				forget(key);
				markMiss(key);
				return undefined;
			}
			clearMiss(key);
			if (!isFreshKey(key)) remember(key, envl, false);
			return envl;
		})().finally(() => {
			readInflight.delete(key);
			deletedMidRead.delete(key);
		});
		readInflight.set(key, job);
		return job;
	};

	const readPlain = async (key: string): Promise<Envelope | undefined> => {
		if (missFresh(key)) return undefined;
		const local = overlay.get(key);
		if (local) {
			if (overlayFresh(key, local, Date.now())) return local.env;
			forget(key);
		}
		const env = await getRemote(key);
		if (!env) markMiss(key);
		return env;
	};

	const readPointed = async (
		key: string,
		pick: FreshPointer,
	): Promise<Envelope | undefined> => {
		const got = await readCopy(key, pick.nonce);
		const own = changedAt.get(key) ?? Number.NEGATIVE_INFINITY;
		return got && got.w >= own ? got.env : readPlain(key);
	};

	const read = async (key: string): Promise<Envelope | undefined> => {
		const pick = await freshPick(key);
		return pick ? readPointed(key, pick) : readPlain(key);
	};

	const write = async (
		key: string,
		value: unknown,
		options?: KvSetOptions,
	): Promise<string | null> => {
		const ttlMs = options?.ttlMs;
		const env: Envelope = {
			d: asString(value),
			e: ttlMs != null ? Date.now() + ttlMs : undefined,
		};
		return enqueue(key, async () => {
			if (options?.nx) {
				const existing = await read(key);
				if (existing) return null;
			}
			const prior = freshOn(key) ? noteChange(key) : undefined;
			const at = changedAt.get(key) ?? Date.now();
			const nonce = await freshNonce(key);
			const copy = nonce
				? putCopy(
						key,
						nonce,
						{
							k: key,
							w: at,
							d: env.d,
							...(env.e != null ? { e: env.e } : {}),
						},
						options?.background,
					)
				: undefined;
			try {
				await putRemote(key, env, {
					background: options?.background,
					meta: options?.meta,
				});
			} catch (err) {
				forget(key);
				if (freshOn(key)) undoChange(key, prior);
				await copy;
				throw err;
			}
			rememberWrite(key, env);
			if (nonce) await recordCopy(key, nonce, copy, at);
			return "OK";
		});
	};

	const get = async (key: string): Promise<string | null> => {
		const env = await read(key);
		return env ? env.d : null;
	};

	const del = async (...keys: Array<string | string[]>): Promise<number> => {
		const flat = keys.flat().filter(Boolean);
		if (!flat.length) return 0;
		await Promise.all(
			flat.map((key) =>
				enqueue(key, async () => {
					forget(key);
					markMiss(key);
					if (readInflight.has(key)) deletedMidRead.add(key);
					const prior = freshOn(key) ? noteChange(key) : undefined;
					const at = changedAt.get(key) ?? Date.now();
					const nonce = await freshNonce(key);
					const copy = nonce
						? putCopy(key, nonce, { k: key, w: at, x: 1 })
						: undefined;
					try {
						await remote.delRaw(key);
					} catch (err) {
						clearMiss(key);
						if (freshOn(key)) undoChange(key, prior);
						await copy;
						throw err;
					}
					if (nonce) await recordCopy(key, nonce, copy, at);
				}),
			),
		);
		return flat.length;
	};

	const pointed = async (key: string) => Boolean(await freshPick(key));

	const store: KvStore = {
		get,
		set: write,
		del,
		ttlMs: async (key) => remainingMs(await read(key)),
		pointed,
	};

	const db: Kv = {
		get: async (key) => (await get(key)) ?? undefined,
		set: async (key, value, ttlMs, meta) => {
			await write(key, value, {
				...(ttlMs ? { ttlMs } : {}),
				...(meta ? { meta } : {}),
			});
		},
		del: async (key) => {
			await del(key);
		},
		list: async (prefix) =>
			(await remote.listRaw(prefix)).map((item) => ({
				key: item.name,
				meta: item.metadata,
			})),
		pointed,
	};

	return { store, db, label: remote.label };
}
