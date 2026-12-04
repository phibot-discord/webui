import {
	CARD_DIRECT_HEADER,
	CARD_PROGRESS_HEADER,
	CARD_PROGRESS_TYPE,
	readCardProgress,
} from "@/lib/card-progress";
import {
	CARD_STATS_HEADER,
	type CardStats,
	parseCardStats,
} from "@/lib/card-stats";
import type { CardPhase } from "@/phi/lib/external";

const CARD_FETCH_REUSE_MS = 2_500;
const CARD_FETCH_MAX = 8;
const CARD_FETCH_TIMEOUT_MS = 80_000;
/** Covers the server's 10 s per-process memo of the token and save, plus slack */
const CARD_FRESH_MS = 15_000;
const CARD_CACHE_NAME = "phi-cards-v1";
const CARD_CACHE_MAX = 16;
const CARD_CACHE_ETAG = "x-phi-etag";

type CardBlob = {
	url: string;
	stats?: CardStats;
};

type Slot = {
	promise: Promise<CardBlob>;
	at: number;
	value?: CardBlob;
	phase?: CardPhase;
	watchers: Set<(phase: CardPhase) => void>;
};

const slots = new Map<string, Slot>();
let freshUntil = 0;

function browserCacheKey(src: string): string {
	const base =
		typeof location === "object" && location?.origin
			? location.origin
			: "https://card-cache.local";
	return new URL(src, base).href;
}

function unquoteEtag(raw: string | null): string | undefined {
	if (!raw) return undefined;
	const clean = raw.trim().replace(/^W\//, "").replace(/^"|"$/g, "");
	return clean || undefined;
}

async function readBrowserCard(
	src: string,
): Promise<{ blob: Blob; etag: string } | undefined> {
	if (typeof caches === "undefined") return undefined;
	try {
		const cache = await caches.open(CARD_CACHE_NAME);
		const hit = await cache.match(browserCacheKey(src));
		if (!hit) return undefined;
		const etag = hit.headers.get(CARD_CACHE_ETAG);
		if (!etag) return undefined;
		return { blob: await hit.blob(), etag };
	} catch {
		return undefined;
	}
}

async function writeBrowserCard(
	src: string,
	blob: Blob,
	etag: string,
): Promise<void> {
	if (typeof caches === "undefined" || !etag) return;
	try {
		const cache = await caches.open(CARD_CACHE_NAME);
		const key = browserCacheKey(src);
		await cache.put(
			key,
			new Response(blob, {
				headers: {
					"content-type": blob.type || "image/webp",
					[CARD_CACHE_ETAG]: etag,
				},
			}),
		);
		const keys = await cache.keys();
		if (keys.length > CARD_CACHE_MAX) {
			for (const old of keys.slice(0, keys.length - CARD_CACHE_MAX)) {
				if (old.url !== key) await cache.delete(old);
			}
		}
	} catch {}
}

async function clearBrowserCards(): Promise<void> {
	if (typeof caches === "undefined") return;
	try {
		await caches.delete(CARD_CACHE_NAME);
	} catch {}
}

/** `fresh` also skips the browser cache and the server memo briefly */
export function clearCardBlobs(opts: { fresh?: boolean } = {}) {
	for (const slot of slots.values()) {
		if (slot.value) forgetUrl(slot.value.url);
	}
	slots.clear();
	if (opts.fresh) {
		freshUntil = Date.now() + CARD_FRESH_MS;
		void clearBrowserCards();
	}
}

export function resetCardFetchCacheForTest() {
	clearCardBlobs();
	freshUntil = 0;
}

export function peekCardBlob(src: string): CardBlob | undefined {
	const slot = slots.get(src);
	if (!slot?.value) return undefined;
	if (Date.now() - slot.at > CARD_FETCH_REUSE_MS) return undefined;
	return slot.value;
}

export function loadCardBlob(
	src: string,
	onPhase?: (phase: CardPhase) => void,
): Promise<CardBlob> {
	const now = Date.now();
	const hit = slots.get(src);
	if (hit?.value && now - hit.at <= CARD_FETCH_REUSE_MS) {
		return Promise.resolve(hit.value);
	}
	if (hit && !hit.value) {
		if (onPhase) {
			hit.watchers.add(onPhase);
			if (hit.phase) onPhase(hit.phase);
		}
		return hit.promise;
	}
	if (hit?.value) {
		slots.delete(src);
		forgetUrl(hit.value.url);
	}
	const watchers = new Set(onPhase ? [onPhase] : []);
	// Called after the response starts, so `slot` is set by then
	const promise = fetchCard(src, (phase) => {
		slot.phase = phase;
		for (const watch of watchers) watch(phase);
	});
	const slot: Slot = { promise, at: now, watchers };
	slots.set(src, slot);
	trimSlots();
	promise.then(
		(value) => {
			watchers.clear();
			if (slots.get(src) !== slot) {
				forgetUrl(value.url);
				return;
			}
			slot.value = value;
			slot.at = Date.now();
		},
		() => {
			watchers.clear();
			if (slots.get(src) === slot) slots.delete(src);
		},
	);
	return promise;
}

async function cardFromResponse(
	src: string,
	privateCard: boolean,
	res: Response,
	t0: number,
): Promise<CardBlob> {
	const parsed =
		parseCardStats(res.headers.get(CARD_STATS_HEADER)) ??
		(res.redirected
			? {
					cache: "hit" as const,
					store: "r2" as const,
					cacheMs: 0,
					totalMs: Math.round(performance.now() - t0),
				}
			: undefined);
	const blob = await res.blob();
	if (privateCard) {
		const etag = unquoteEtag(res.headers.get("etag"));
		const cc = res.headers.get("cache-control") ?? "";
		if (etag && !/no-store/i.test(cc)) {
			void writeBrowserCard(src, blob, etag);
		}
	}
	return cardFromBlob(blob, parsed, t0);
}

function cardFromBlob(
	blob: Blob,
	parsed: CardStats | undefined,
	t0: number,
): CardBlob {
	const waitMs = Math.round(performance.now() - t0);
	const stats = parsed
		? { ...parsed, waitMs }
		: { cache: "miss" as const, cacheMs: 0, totalMs: waitMs, waitMs };
	return { url: URL.createObjectURL(blob), stats };
}

function httpError(data: { error?: string; code?: string }, fallback: string) {
	const err = new Error(data.error || fallback) as Error & { code?: string };
	err.name = "http";
	err.code = data.code;
	return err;
}

async function fetchCardAttempt(
	src: string,
	onPhase: ((phase: CardPhase) => void) | undefined,
	signal: AbortSignal,
	t0: number,
	retried: boolean,
): Promise<CardBlob> {
	const privateCard =
		src.startsWith("/api/card/") || src.startsWith("/api/phira/card/");
	const reload = retried || Date.now() < freshUntil;
	const cached =
		privateCard && !reload ? await readBrowserCard(src) : undefined;
	const headers: Record<string, string> = {};
	if (privateCard) {
		headers[CARD_PROGRESS_HEADER] = "1";
		headers[CARD_DIRECT_HEADER] = "1";
	}
	if (cached) {
		headers["if-none-match"] = `"${cached.etag}"`;
	}
	// A revisit is a 304 answered from the browser's copy; right after a save change, "reload" skips it
	const res = await fetch(src, {
		cache: reload ? "reload" : "no-cache",
		signal,
		headers: Object.keys(headers).length ? headers : undefined,
	});
	if (res.status === 304 && cached) {
		const parsed = parseCardStats(res.headers.get(CARD_STATS_HEADER));
		return cardFromBlob(
			cached.blob,
			parsed ?? {
				cache: "hit",
				revalidated: true,
				cacheMs: 0,
				totalMs: Math.round(performance.now() - t0),
			},
			t0,
		);
	}
	if (
		res.ok &&
		res.body &&
		res.headers.get("content-type")?.startsWith(CARD_PROGRESS_TYPE)
	) {
		const out = await readCardProgress(res.body, onPhase);
		if ("done" in out) {
			if (out.done.url) {
				const workerRes = await fetch(out.done.url, {
					mode: "cors",
					credentials: "omit",
					signal,
				});
				if (workerRes.ok) {
					const blob = await workerRes.blob();
					if (out.done.etag && !out.done.stats?.missing?.length) {
						void writeBrowserCard(src, blob, out.done.etag);
					}
					return cardFromBlob(blob, out.done.stats, t0);
				}
				if (!retried) {
					return fetchCardAttempt(src, onPhase, signal, t0, true);
				}
				throw httpError({}, workerRes.statusText || "error");
			}
			const blob = new Blob(out.image as BlobPart[], {
				type: out.done.mime,
			});
			if (out.done.etag) {
				void writeBrowserCard(src, blob, out.done.etag);
			}
			return cardFromBlob(blob, out.done.stats, t0);
		}
		throw httpError(out.error, out.error.error || "error");
	}
	if (res.ok) return cardFromResponse(src, privateCard, res, t0);
	const data = (await res.json().catch(() => ({
		error: res.statusText,
	}))) as { error?: string; code?: string };
	throw httpError(data, res.statusText || "error");
}

async function fetchCard(
	src: string,
	onPhase?: (phase: CardPhase) => void,
): Promise<CardBlob> {
	const ctrl = new AbortController();
	const timer = setTimeout(() => ctrl.abort(), CARD_FETCH_TIMEOUT_MS);
	const t0 = performance.now();
	try {
		return await fetchCardAttempt(src, onPhase, ctrl.signal, t0, false);
	} catch (err) {
		if (err instanceof Error && err.name === "http") throw err;
		const abort =
			(err instanceof DOMException && err.name === "AbortError") ||
			(err instanceof Error &&
				(err.name === "AbortError" || err.name === "TimeoutError"));
		const fail = new Error(abort ? "abort" : "network");
		fail.name = abort ? "abort" : "network";
		throw fail;
	} finally {
		clearTimeout(timer);
	}
}

function forgetUrl(url: string) {
	URL.revokeObjectURL(url);
}

function trimSlots() {
	while (slots.size > CARD_FETCH_MAX) {
		const oldest = slots.keys().next().value;
		if (oldest === undefined) return;
		const slot = slots.get(oldest);
		slots.delete(oldest);
		if (slot?.value) forgetUrl(slot.value.url);
	}
}
