import { phiraThumbUrl } from "@/lib/phira-account";
import { PROXY_KEY_HEADER } from "@/phi/lib/const";
import { outgoingAgent, outgoingFetch, socketTimeouts } from "./outgoing";
import { phiraApiBase, shouldProxyPhiraUrl } from "./phira-api";
import {
	type PhiraR2Store,
	phiraImageR2Key,
	readPhiraR2,
	writePhiraR2,
} from "./phira-r2-cache";
import { poolAll } from "./pool";

const FETCH_TIMEOUT_MS = 25_000;
const IMG_MAX_ATTEMPTS = 2;
const RETRYABLE_IMG_STATUS = new Set([502, 503, 504]);
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const DEFAULT_CONCURRENCY = 16;

const EXTS = [".webp", ".png", ".jpg", ".gif"] as const;
export type PhiraImageExt = (typeof EXTS)[number];

const MIME_BY_EXT: Record<PhiraImageExt, string> = {
	".webp": "image/webp",
	".png": "image/png",
	".jpg": "image/jpeg",
	".gif": "image/gif",
};

const phiraImgAgent = outgoingAgent(
	{
		connections: 16,
		pipelining: 1,
		keepAliveTimeout: 10_000,
		keepAliveMaxTimeout: 30_000,
		headersTimeout: FETCH_TIMEOUT_MS,
		bodyTimeout: FETCH_TIMEOUT_MS,
		...socketTimeouts(FETCH_TIMEOUT_MS),
	},
	{ retry: false },
);

const ALLOWED_HOSTS = new Set([
	"phira.5wyxi.com",
	"phira-cdn.5wyxi.com",
	"files.phira.cn",
	"api.phira.cn",
	"phira.mivik.cn",
]);

const ALLOWED_HOST_SUFFIXES = [
	".5wyxi.com",
	".phira.cn",
	".phira.moe",
	".mivik.cn",
];

/** Deduplicates simultaneous requests for the same URL during a single render; never retains bytes */
const locating = new Map<string, Promise<string | undefined>>();

export function isAllowedPhiraImageUrl(
	raw: string,
	env: Record<string, string | undefined> = process.env,
): boolean {
	let parsed: URL;
	try {
		parsed = new URL(raw);
	} catch {
		return false;
	}
	if (parsed.protocol !== "https:") return false;
	const host = parsed.hostname.toLowerCase();
	if (
		ALLOWED_HOSTS.has(host) ||
		ALLOWED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
	) {
		return true;
	}
	try {
		const apiUrl = new URL(phiraApiBase(env));
		return (
			apiUrl.protocol === "https:" && apiUrl.hostname.toLowerCase() === host
		);
	} catch {
		return false;
	}
}

function startsWith(bytes: Uint8Array, sig: number[], at = 0): boolean {
	if (bytes.byteLength < at + sig.length) return false;
	return sig.every((v, i) => bytes[at + i] === v);
}

/** Sniffs image format from magic bytes because Phira CDN serves images as application/octet-stream */
export function detectImageExt(bytes: Uint8Array): PhiraImageExt | undefined {
	if (
		startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
		startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
	) {
		return ".webp";
	}
	if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])) return ".png";
	if (startsWith(bytes, [0xff, 0xd8, 0xff])) return ".jpg";
	if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) return ".gif";
	return undefined;
}

export function mimeForImageExt(ext: PhiraImageExt): string {
	return MIME_BY_EXT[ext];
}

function toDataUri(bytes: Buffer, ext: PhiraImageExt): string {
	return `data:${MIME_BY_EXT[ext]};base64,${bytes.toString("base64")}`;
}

async function readCapped(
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
	if (!size) return undefined;
	return Buffer.concat(chunks, size);
}

type FetchLike = (
	input: string | URL | Request,
	init?: RequestInit,
) => Promise<Response>;

async function fetchHopWithRetry(
	current: string,
	fetchFn?: FetchLike,
): Promise<Response | undefined> {
	const headers = { "User-Agent": "PhiBot-WebUI" };
	for (let attempt = 1; attempt <= IMG_MAX_ATTEMPTS; attempt++) {
		const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
		let res: Response;
		try {
			if (fetchFn) {
				res = await fetchFn(current, { redirect: "manual", headers, signal });
			} else {
				const proxy = shouldProxyPhiraUrl(current);
				if (proxy) {
					res = await outgoingFetch(proxy.url, {
						redirect: "manual",
						headers: {
							...headers,
							[PROXY_KEY_HEADER]: proxy.key,
							"x-phira-target": current,
						},
						signal,
						dispatcher: phiraImgAgent,
					});
				} else {
					res = await outgoingFetch(current, {
						redirect: "manual",
						headers,
						signal,
						dispatcher: phiraImgAgent,
					});
				}
			}
		} catch {
			if (attempt < IMG_MAX_ATTEMPTS) continue;
			return undefined;
		}
		if (RETRYABLE_IMG_STATUS.has(res.status) && attempt < IMG_MAX_ATTEMPTS) {
			await res.body?.cancel().catch(() => {});
			continue;
		}
		return res;
	}
	return undefined;
}

async function fetchAllowedImage(
	url: string,
	fetchFn?: FetchLike,
): Promise<{ bytes: Buffer; ext: PhiraImageExt } | undefined> {
	let current = url;
	for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
		if (!isAllowedPhiraImageUrl(current)) return undefined;
		const res = await fetchHopWithRetry(current, fetchFn);
		if (!res) return undefined;
		if (res.status >= 300 && res.status < 400) {
			const loc = res.headers.get("location");
			await res.body?.cancel().catch(() => {});
			if (!loc) return undefined;
			try {
				current = new URL(loc, current).href;
			} catch {
				return undefined;
			}
			continue;
		}
		if (!res.ok) {
			await res.body?.cancel().catch(() => {});
			return undefined;
		}
		const bytes = await readCapped(res, MAX_IMAGE_BYTES);
		if (!bytes) return undefined;
		const ext = detectImageExt(bytes);
		if (!ext) return undefined;
		return { bytes, ext };
	}
	return undefined;
}

async function readR2Image(
	url: string,
	r2?: PhiraR2Store,
): Promise<{ bytes: Buffer; ext: PhiraImageExt } | undefined> {
	const bytes = await readPhiraR2(phiraImageR2Key(url), r2);
	if (!bytes?.byteLength) return undefined;
	const ext = detectImageExt(bytes);
	return ext ? { bytes, ext } : undefined;
}

async function resolveImage(
	raw: string,
	opts: { thumb?: boolean; fetchFn?: FetchLike; r2?: PhiraR2Store },
): Promise<string | undefined> {
	if (!isAllowedPhiraImageUrl(raw)) return undefined;
	const thumbUrl = opts.thumb ? phiraThumbUrl(raw) : "";
	const hasThumb = Boolean(thumbUrl && thumbUrl !== raw);
	const primaryUrl = hasThumb ? thumbUrl : raw;

	// 1. Permanent R2 cache check for primary target
	const cachedPrimary = await readR2Image(primaryUrl, opts.r2);
	if (cachedPrimary) {
		return toDataUri(cachedPrimary.bytes, cachedPrimary.ext);
	}

	// 2. Fetch primary from Phira CDN and persist permanently to R2
	const fetchedPrimary = await fetchAllowedImage(primaryUrl, opts.fetchFn);
	if (fetchedPrimary) {
		void writePhiraR2(
			phiraImageR2Key(primaryUrl),
			fetchedPrimary.bytes,
			MIME_BY_EXT[fetchedPrimary.ext],
			opts.r2,
		);
		return toDataUri(fetchedPrimary.bytes, fetchedPrimary.ext);
	}

	// 3. Thumbnail fallback: try R2 then Phira for full-resolution URL
	if (hasThumb) {
		const cachedFull = await readR2Image(raw, opts.r2);
		if (cachedFull) {
			void writePhiraR2(
				phiraImageR2Key(primaryUrl),
				cachedFull.bytes,
				MIME_BY_EXT[cachedFull.ext],
				opts.r2,
			);
			return toDataUri(cachedFull.bytes, cachedFull.ext);
		}
		const fetchedFull = await fetchAllowedImage(raw, opts.fetchFn);
		if (fetchedFull) {
			const mime = MIME_BY_EXT[fetchedFull.ext];
			void writePhiraR2(phiraImageR2Key(raw), fetchedFull.bytes, mime, opts.r2);
			void writePhiraR2(
				phiraImageR2Key(primaryUrl),
				fetchedFull.bytes,
				mime,
				opts.r2,
			);
			return toDataUri(fetchedFull.bytes, fetchedFull.ext);
		}
	}
	return undefined;
}

/**
 * Loads a Phira image from permanent R2 cache, or fetches from Phira CDN and caches to R2.
 * Returns an inline `data:` URI so card renders never rely on ephemeral Vercel disk cache.
 */
export async function cachePhiraImage(
	url: string | null | undefined,
	opts: { thumb?: boolean; fetchFn?: FetchLike; r2?: PhiraR2Store } = {},
): Promise<string | undefined> {
	const raw = url?.trim();
	if (!raw || !isAllowedPhiraImageUrl(raw)) return undefined;
	// Avoid sharing in-flight map across custom test stores
	if (opts.r2 || opts.fetchFn) return resolveImage(raw, opts);

	const key = phiraImageKey(raw, opts.thumb);
	const pending = locating.get(key);
	if (pending) return pending;

	const job = resolveImage(raw, opts).finally(() => locating.delete(key));
	locating.set(key, job);
	return job;
}

export type PhiraImageRequest = {
	url: string;
	thumb?: boolean;
};

/**
 * Fetches a batch of Phira illustrations/avatars in parallel (R2 first, Phira CDN on miss).
 * Map values are inline `data:image/...;base64,...` URIs keyed by `phiraImageKey(url, thumb)`.
 */
export async function prefetchPhiraImages(
	items: PhiraImageRequest[],
	opts: {
		concurrency?: number;
		fetchFn?: FetchLike;
		r2?: PhiraR2Store;
	} = {},
): Promise<{ map: Map<string, string>; failed: number }> {
	const unique = new Map<string, PhiraImageRequest>();
	for (const item of items) {
		const url = item.url?.trim();
		if (!url) continue;
		const key = phiraImageKey(url, item.thumb);
		if (!unique.has(key)) unique.set(key, { url, thumb: item.thumb });
	}
	const map = new Map<string, string>();
	if (!unique.size) return { map, failed: 0 };

	let failed = 0;
	await poolAll(
		[...unique.entries()],
		opts.concurrency ?? DEFAULT_CONCURRENCY,
		async ([key, req]) => {
			const dataUri = await cachePhiraImage(req.url, {
				thumb: req.thumb,
				fetchFn: opts.fetchFn,
				r2: opts.r2,
			});
			if (dataUri) {
				map.set(key, dataUri);
			} else {
				failed += 1;
			}
		},
	);
	return { map, failed };
}

export function phiraImageKey(url: string, thumb = false): string {
	return `${thumb ? "thumb" : "full"}:${url.trim()}`;
}

export function resetPhiraImageCacheForTest() {
	locating.clear();
}
