import { refreshedVersion } from "@/lib/asset-refresh";
import { changesInPlace, publicAssetUrl } from "@/lib/assets";
import { evictOldest } from "@/phi/lib/lru";
import { assetVersion, versionsSettled } from "./assets";
import { cfFail, cfFetch } from "./cf-fetch";
import { logger } from "./logger";
import {
	objectRequest,
	type R2Config,
	r2Config,
	r2WriteReady,
} from "./r2-base";

export {
	HTML_PREFIX,
	ILL_PREFIX,
	INFO_PREFIX,
	type R2Config,
	r2BucketName,
	r2CacheConfig,
	r2Config,
	r2Ready,
	r2WriteReady,
} from "./r2-base";

const inflight = new Map<string, Promise<Buffer | undefined>>();
const missing = new Map<string, number>();
const MISSING_TTL_MS = 15 * 60 * 1000;
const MISSING_MAX = 4_000;

function missingKey(bucket: string, key: string) {
	return `${bucket}\0${key}`;
}

function knownMissing(key: string, bucket = r2Config().bucket) {
	const mk = missingKey(bucket, key);
	const until = missing.get(mk);
	if (until == null) return false;
	if (until > Date.now()) return true;
	missing.delete(mk);
	return false;
}

function rememberMissing(key: string, bucket = r2Config().bucket) {
	const mk = missingKey(bucket, key);
	missing.delete(mk);
	missing.set(mk, Date.now() + MISSING_TTL_MS);
	evictOldest(missing, MISSING_MAX);
}

/** `token`: the visitor's Refresh files token, for links a page renders (asset-links.ts) */
export function publicObjectUrl(
	key: string,
	cfg = r2Config(),
	token?: string,
): string | undefined {
	if (!cfg.publicBase) return;
	const version = assetVersion(key.replace(/^\//, ""));
	return publicAssetUrl(cfg.publicBase, key, refreshedVersion(version, token));
}

let lastReadError: number | undefined;

function recordR2Error() {
	lastReadError = performance.now();
}

export function r2ErrorSince(t: number): boolean {
	return lastReadError !== undefined && lastReadError >= t;
}

export function resetR2ErrorForTest() {
	lastReadError = undefined;
}

async function readPublic(
	cfg: R2Config,
	key: string,
): Promise<Buffer | false | undefined> {
	const url = publicObjectUrl(key, cfg);
	if (!url) return;
	const res = await cfFetch(url);
	if (res.ok) return Buffer.from(await res.arrayBuffer());
	if (res.status === 404) return false;
	recordR2Error();
	logger.warn(`r2 public ${res.status} ${key}`);
	return undefined;
}

async function readApi(
	cfg: R2Config,
	key: string,
): Promise<Buffer | false | undefined> {
	if (!r2WriteReady(cfg)) return undefined;
	const req = objectRequest(cfg, "GET", key);
	const res = await cfFetch(req.url, { headers: req.headers });
	if (res.ok) return Buffer.from(await res.arrayBuffer());
	if (res.status === 404) return false;
	recordR2Error();
	logger.warn(`r2 get ${res.status} ${key}`);
	return undefined;
}

/** After a public-domain failure, use the API until then */
let publicBrokenUntil = 0;
const PUBLIC_RETRY_MS = 60_000;

/** The edge copy is trusted only under a versioned link; in-place data and unknown keys go through the API */
export function readsViaEdge(key: string, api: boolean): boolean {
	if (!api) return true;
	return !changesInPlace(key) && Boolean(assetVersion(key));
}

async function viaEdge(key: string, api: boolean): Promise<boolean> {
	if (api && !changesInPlace(key)) await versionsSettled();
	return readsViaEdge(key, api);
}

/** `false`: absent (404); `undefined`: unknown or error */
async function loadR2Object(
	key: string,
	fresh: boolean,
): Promise<Buffer | false | undefined> {
	const cfg = r2Config();
	const api = r2WriteReady(cfg);
	if (api && (fresh || !(await viaEdge(key, api)))) return readApi(cfg, key);
	if (cfg.publicBase && Date.now() >= publicBrokenUntil) {
		try {
			const pub = await readPublic(cfg, key);
			if (Buffer.isBuffer(pub) || pub === false) return pub;
		} catch (err) {
			recordR2Error();
			// Requests already in flight all fail together; report the outage once
			if (Date.now() >= publicBrokenUntil) {
				logger.warn(
					`r2 public paused ${PUBLIC_RETRY_MS / 1000}s: ${err instanceof Error ? err.message : err}`,
				);
			}
			publicBrokenUntil = Date.now() + PUBLIC_RETRY_MS;
		}
	}
	return readApi(cfg, key);
}

export type R2Stream = {
	body: ReadableStream<Uint8Array>;
	length?: number;
};

async function openStream(
	url: string,
	headers?: Record<string, string>,
): Promise<R2Stream | false | undefined> {
	// fetch inflates a compressed body: ask for the stored bytes, and drop the length if they still come encoded
	const res = await cfFetch(url, {
		headers: { ...headers, "Accept-Encoding": "identity" },
		stream: true,
	});
	if (res.ok && res.body) {
		const encoding = (res.headers.get("content-encoding") || "identity")
			.trim()
			.toLowerCase();
		const length = Number(res.headers.get("content-length"));
		return {
			body: res.body,
			length:
				encoding === "identity" && Number.isFinite(length) && length > 0
					? length
					: undefined,
		};
	}
	await res.body?.cancel().catch(() => undefined);
	if (res.status === 404) return false;
	logger.warn(
		`r2 stream ${res.status} ${new URL(url).pathname.replace(/^.*\/objects\//, "")}`,
	);
	return undefined;
}

/** Piped, not buffered, so large objects (Phira packs) escape the 4.5 MB function body limit */
export async function streamR2Object(
	key: string,
): Promise<R2Stream | undefined> {
	const k = key.replace(/^\//, "");
	const cfg = r2Config();
	if (knownMissing(k, cfg.bucket)) return undefined;
	const pub = publicObjectUrl(k, cfg);
	const edge = await viaEdge(k, r2WriteReady(cfg));
	if (pub && edge && Date.now() >= publicBrokenUntil) {
		try {
			const got = await openStream(pub);
			if (got === false) {
				rememberMissing(k, cfg.bucket);
				return undefined;
			}
			if (got) return got;
		} catch (err) {
			recordR2Error();
			if (Date.now() >= publicBrokenUntil) {
				logger.warn(
					`r2 public stream failed: ${err instanceof Error ? err.message : err}`,
				);
			}
			publicBrokenUntil = Date.now() + PUBLIC_RETRY_MS;
		}
	}
	if (!r2WriteReady(cfg)) return undefined;
	const req = objectRequest(cfg, "GET", k);
	const got = await openStream(req.url, req.headers);
	if (got === false) rememberMissing(k, cfg.bucket);
	return got || undefined;
}

export async function fetchR2Object(
	key: string,
	opts: { negative?: boolean; fresh?: boolean } = {},
): Promise<Buffer | undefined> {
	const k = key.replace(/^\//, "");
	const cfg = r2Config();
	const negative = opts.negative !== false;
	if (negative && knownMissing(k, cfg.bucket)) return undefined;
	const fresh = opts.fresh === true;
	const ik = `${fresh ? "1" : "0"}\0${cfg.bucket}\0${k}`;
	const pending = inflight.get(ik);
	if (pending) return pending;
	const job = loadR2Object(k, fresh)
		.then((buf) => {
			if (buf === false) {
				if (negative) rememberMissing(k, cfg.bucket);
				return undefined;
			}
			return buf;
		})
		.finally(() => inflight.delete(ik));
	inflight.set(ik, job);
	return job;
}

export async function putR2Object(
	key: string,
	body: Buffer,
	contentType = "application/octet-stream",
	extra: {
		contentDisposition?: string;
		background?: boolean;
		timeoutMs?: number;
		cfg?: R2Config;
	} = {},
): Promise<void> {
	const cfg = extra.cfg ?? r2Config();
	if (!r2WriteReady(cfg)) {
		throw new Error("R2 write is not configured");
	}
	const k = key.replace(/^\//, "");
	const req = objectRequest(cfg, "PUT", k, body);
	const headers: Record<string, string> = {
		...req.headers,
		"Content-Type": contentType,
	};
	if (extra.contentDisposition) {
		headers["Content-Disposition"] = extra.contentDisposition;
	}
	const res = await cfFetch(req.url, {
		method: "PUT",
		headers,
		body,
		background: extra.background,
		timeoutMs: extra.timeoutMs,
	});
	if (!res.ok) await cfFail(res, `R2 PUT ${k}`);
	missing.delete(missingKey(cfg.bucket, k));
}

export async function deleteR2Object(
	key: string,
	cfg = r2Config(),
): Promise<void> {
	if (!r2WriteReady(cfg)) throw new Error("R2 write is not configured");
	const k = key.replace(/^\//, "");
	const req = objectRequest(cfg, "DELETE", k);
	const res = await cfFetch(req.url, {
		method: "DELETE",
		headers: req.headers,
	});
	if (!res.ok && res.status !== 404) await cfFail(res, `R2 DELETE ${k}`);
}

/** One object through the API, uncached: for a private bucket. Undefined when it is absent or the read fails */
export async function readPrivateR2Object(
	key: string,
	cfg: R2Config,
): Promise<Buffer | undefined> {
	const got = await readApi(cfg, key);
	return Buffer.isBuffer(got) ? got : undefined;
}
