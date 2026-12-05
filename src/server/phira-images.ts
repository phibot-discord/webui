import { phiraThumbUrl } from "@/lib/phira-account";
import { PROXY_KEY_HEADER } from "@/phi/lib/const";
import { evictOldest } from "@/phi/lib/lru";
import { outgoingAgent, outgoingFetch, socketTimeouts } from "./outgoing";
import { phiraApiBase, shouldProxyPhiraUrl } from "./phira-api";
import {
	type PhiraR2Store,
	phiraImageR2Key,
	readPhiraR2,
	resetPhiraR2MemCacheForTest,
	writePhiraR2,
} from "./phira-r2-cache";
import { poolAll } from "./pool";
import { registerMemImage, resetMemImagesForTest } from "./render/mem-images";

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
	{ retry: false, blockPrivateIps: true },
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

const PERMANENT_MISS_STATUS = new Set([404, 410]);
const MISSING_TTL_MS = 15 * 60 * 1000;
const MISSING_MAX = 2_000;

type ImageOutcome = { src?: string; permanent?: boolean };

const locating = new Map<string, Promise<ImageOutcome>>();
const missingImages = new Map<string, number>();

function isKnownMissing(url: string): boolean {
	const until = missingImages.get(url);
	if (until == null) return false;
	if (until > Date.now()) return true;
	missingImages.delete(url);
	return false;
}

function rememberMissing(url: string): void {
	missingImages.delete(url);
	missingImages.set(url, Date.now() + MISSING_TTL_MS);
	evictOldest(missingImages, MISSING_MAX);
}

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

type FetchImageResult =
	| { ok: true; bytes: Buffer; ext: PhiraImageExt }
	| { ok: false; permanent: boolean };

async function fetchAllowedImage(
	url: string,
	fetchFn?: FetchLike,
): Promise<FetchImageResult> {
	let current = url;
	for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
		if (!isAllowedPhiraImageUrl(current)) return { ok: false, permanent: true };
		const res = await fetchHopWithRetry(current, fetchFn);
		if (!res) return { ok: false, permanent: false };
		if (res.status >= 300 && res.status < 400) {
			const loc = res.headers.get("location");
			await res.body?.cancel().catch(() => {});
			if (!loc) return { ok: false, permanent: false };
			try {
				current = new URL(loc, current).href;
			} catch {
				return { ok: false, permanent: true };
			}
			continue;
		}
		if (!res.ok) {
			await res.body?.cancel().catch(() => {});
			return { ok: false, permanent: PERMANENT_MISS_STATUS.has(res.status) };
		}
		const bytes = await readCapped(res, MAX_IMAGE_BYTES);
		if (!bytes) return { ok: false, permanent: false };
		const ext = detectImageExt(bytes);
		if (!ext) return { ok: false, permanent: false };
		return { ok: true, bytes, ext };
	}
	return { ok: false, permanent: false };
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

function formatResolvedImage(
	key: string,
	img: { bytes: Buffer; ext: PhiraImageExt },
	ref?: boolean,
): string {
	if (ref) {
		const memUrl = registerMemImage(key, img.bytes, img.ext);
		if (memUrl) return memUrl;
	}
	return toDataUri(img.bytes, img.ext);
}

async function resolveImage(
	raw: string,
	opts: {
		thumb?: boolean;
		ref?: boolean;
		fetchFn?: FetchLike;
		r2?: PhiraR2Store;
	},
): Promise<ImageOutcome> {
	if (!isAllowedPhiraImageUrl(raw)) return { permanent: true };
	const thumbUrl = opts.thumb ? phiraThumbUrl(raw) : "";
	const hasThumb = Boolean(thumbUrl && thumbUrl !== raw);
	const primaryUrl = hasThumb ? thumbUrl : raw;
	const memKey = `phira:${primaryUrl}`;
	const negativeKey = hasThumb ? `${primaryUrl}\0${raw}` : primaryUrl;
	const useNeg = !opts.r2 && !opts.fetchFn;

	if (useNeg && isKnownMissing(negativeKey)) {
		return { permanent: true };
	}

	const cachedPrimary = await readR2Image(primaryUrl, opts.r2);
	if (cachedPrimary) {
		return { src: formatResolvedImage(memKey, cachedPrimary, opts.ref) };
	}

	const fetchedPrimary = await fetchAllowedImage(primaryUrl, opts.fetchFn);
	if (fetchedPrimary.ok) {
		void writePhiraR2(
			phiraImageR2Key(primaryUrl),
			fetchedPrimary.bytes,
			MIME_BY_EXT[fetchedPrimary.ext],
			opts.r2,
		);
		return { src: formatResolvedImage(memKey, fetchedPrimary, opts.ref) };
	}

	if (hasThumb) {
		const cachedFull = await readR2Image(raw, opts.r2);
		if (cachedFull) {
			void writePhiraR2(
				phiraImageR2Key(primaryUrl),
				cachedFull.bytes,
				MIME_BY_EXT[cachedFull.ext],
				opts.r2,
			);
			return { src: formatResolvedImage(memKey, cachedFull, opts.ref) };
		}
		const fetchedFull = await fetchAllowedImage(raw, opts.fetchFn);
		if (fetchedFull.ok) {
			const mime = MIME_BY_EXT[fetchedFull.ext];
			void writePhiraR2(phiraImageR2Key(raw), fetchedFull.bytes, mime, opts.r2);
			void writePhiraR2(
				phiraImageR2Key(primaryUrl),
				fetchedFull.bytes,
				mime,
				opts.r2,
			);
			return { src: formatResolvedImage(memKey, fetchedFull, opts.ref) };
		}
		const permanent = fetchedPrimary.permanent && fetchedFull.permanent;
		if (permanent && useNeg) rememberMissing(negativeKey);
		return { permanent };
	}
	if (fetchedPrimary.permanent && useNeg) rememberMissing(negativeKey);
	return { permanent: fetchedPrimary.permanent };
}

async function cachePhiraImageOutcome(
	url: string | null | undefined,
	opts: {
		thumb?: boolean;
		ref?: boolean;
		fetchFn?: FetchLike;
		r2?: PhiraR2Store;
	} = {},
): Promise<ImageOutcome> {
	const raw = url?.trim();
	if (!raw || !isAllowedPhiraImageUrl(raw)) return { permanent: true };
	if (opts.r2 || opts.fetchFn) return resolveImage(raw, opts);

	const key = `${opts.ref ? "ref:" : "data:"}${phiraImageKey(raw, opts.thumb)}`;
	const pending = locating.get(key);
	if (pending) return pending;

	const job = resolveImage(raw, opts).finally(() => locating.delete(key));
	locating.set(key, job);
	return job;
}

export async function cachePhiraImage(
	url: string | null | undefined,
	opts: {
		thumb?: boolean;
		ref?: boolean;
		fetchFn?: FetchLike;
		r2?: PhiraR2Store;
	} = {},
): Promise<string | undefined> {
	return (await cachePhiraImageOutcome(url, opts)).src;
}

export type PhiraImageRequest = {
	url: string;
	thumb?: boolean;
};

export async function prefetchPhiraImages(
	items: PhiraImageRequest[],
	opts: {
		concurrency?: number;
		ref?: boolean;
		fetchFn?: FetchLike;
		r2?: PhiraR2Store;
	} = {},
): Promise<{
	map: Map<string, string>;
	failed: number;
	transientFailed: number;
}> {
	const unique = new Map<string, PhiraImageRequest>();
	for (const item of items) {
		const url = item.url?.trim();
		if (!url) continue;
		const key = phiraImageKey(url, item.thumb);
		if (!unique.has(key)) unique.set(key, { url, thumb: item.thumb });
	}
	const map = new Map<string, string>();
	if (!unique.size) return { map, failed: 0, transientFailed: 0 };

	let failed = 0;
	let transientFailed = 0;
	await poolAll(
		[...unique.entries()],
		opts.concurrency ?? DEFAULT_CONCURRENCY,
		async ([key, req]) => {
			const res = await cachePhiraImageOutcome(req.url, {
				thumb: req.thumb,
				ref: opts.ref,
				fetchFn: opts.fetchFn,
				r2: opts.r2,
			});
			if (res.src) {
				map.set(key, res.src);
			} else {
				failed += 1;
				if (!res.permanent) transientFailed += 1;
			}
		},
	);
	return { map, failed, transientFailed };
}

export function phiraImageKey(url: string, thumb = false): string {
	return `${thumb ? "thumb" : "full"}:${url.trim()}`;
}

export function resetPhiraImageCacheForTest() {
	locating.clear();
	missingImages.clear();
	resetPhiraR2MemCacheForTest();
	resetMemImagesForTest();
}
