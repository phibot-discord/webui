import { createHmac } from "node:crypto";
import { publicAssetUrl } from "@/lib/assets";
import { requestHost } from "@/lib/auth-url";
import { evictOldest } from "@/phi/lib/lru";
import { cfFetch } from "./cf-fetch";
import { logger } from "./logger";
import { putR2Object, type R2Config, r2Config, r2WriteReady } from "./r2";

const CORS_ALLOWED_HOSTS = new Set([
	"phibot.dev",
	"www.phibot.dev",
	"pv.phibot.dev",
	"localhost:3000",
	"localhost:3123",
	"localhost:3471",
]);

const UPLOADED_TTL_MS = 6 * 3600_000;
const UPLOADED_MAX = 4_000;
const HEAD_TIMEOUT_MS = 3_000;
const PUT_TIMEOUT_MS = 8_000;

const uploaded = new Map<string, number>();
const inflight = new Map<string, Promise<OffloadResult>>();

export type OffloadPayload = {
	body: Uint8Array;
	contentType: string;
	contentDisposition?: string;
};

export type OffloadResult =
	| { kind: "redirect"; url: string }
	| { kind: "inline"; body: Uint8Array; contentType: string }
	| { kind: "missing" };

function offloadSecret(): string {
	const key = process.env.AUTH_SECRET?.trim();
	if (key) return key;
	if (process.env.NODE_ENV === "production") {
		throw new Error("r2-offload: set AUTH_SECRET");
	}
	return "phibot-dev-offload";
}

export function offloadKey(prefix: string, seed: string, ext = ""): string {
	const digest = createHmac("sha256", offloadSecret())
		.update(seed)
		.digest("base64url")
		.slice(0, 24);
	return `${prefix}/${digest}${ext}`;
}

export function canOffloadCors(request: Request): boolean {
	const headerHost = requestHost(request.headers).toLowerCase();
	if (headerHost) return CORS_ALLOWED_HOSTS.has(headerHost);
	try {
		return CORS_ALLOWED_HOSTS.has(new URL(request.url).host.toLowerCase());
	} catch {
		return false;
	}
}

export function r2OffloadReady(cfg = r2Config()): boolean {
	return Boolean(cfg.publicBase && r2WriteReady(cfg));
}

function isUploaded(cacheKey: string): boolean {
	const until = uploaded.get(cacheKey);
	if (until == null) return false;
	if (until > Date.now()) {
		uploaded.delete(cacheKey);
		uploaded.set(cacheKey, until);
		return true;
	}
	uploaded.delete(cacheKey);
	return false;
}

function markUploaded(cacheKey: string) {
	uploaded.delete(cacheKey);
	uploaded.set(cacheKey, Date.now() + UPLOADED_TTL_MS);
	evictOldest(uploaded, UPLOADED_MAX);
}

async function headExists(url: string): Promise<boolean> {
	try {
		const res = await cfFetch(url, {
			method: "HEAD",
			timeoutMs: HEAD_TIMEOUT_MS,
		});
		await res.body?.cancel().catch(() => undefined);
		return res.ok;
	} catch {
		return false;
	}
}

export async function offloadToR2(opts: {
	key: string;
	version: string;
	probeHead?: boolean;
	load: () => Promise<OffloadPayload | undefined>;
	cfg?: R2Config;
}): Promise<OffloadResult> {
	const cfg = opts.cfg ?? r2Config();
	if (!r2OffloadReady(cfg)) {
		const loaded = await opts.load();
		return loaded
			? { kind: "inline", body: loaded.body, contentType: loaded.contentType }
			: { kind: "missing" };
	}
	const url = publicAssetUrl(cfg.publicBase, opts.key, opts.version);
	const cacheKey = `${cfg.bucket}\0${opts.key}\0${opts.version}`;
	if (isUploaded(cacheKey)) return { kind: "redirect", url };

	const existing = inflight.get(cacheKey);
	if (existing) return existing;

	const job = (async (): Promise<OffloadResult> => {
		if (opts.probeHead && (await headExists(url))) {
			markUploaded(cacheKey);
			return { kind: "redirect", url };
		}
		const loaded = await opts.load();
		if (!loaded) return { kind: "missing" };
		const buf = Buffer.isBuffer(loaded.body)
			? loaded.body
			: Buffer.from(
					loaded.body.buffer,
					loaded.body.byteOffset,
					loaded.body.byteLength,
				);
		try {
			await putR2Object(opts.key, buf, loaded.contentType, {
				contentDisposition: loaded.contentDisposition,
				cfg,
				timeoutMs: PUT_TIMEOUT_MS,
			});
			markUploaded(cacheKey);
			return { kind: "redirect", url };
		} catch (err) {
			logger.warn(
				`r2 offload put failed (${opts.key}): ${err instanceof Error ? err.message : err}`,
			);
			return {
				kind: "inline",
				body: loaded.body,
				contentType: loaded.contentType,
			};
		}
	})().finally(() => {
		inflight.delete(cacheKey);
	});
	inflight.set(cacheKey, job);
	return job;
}

export function r2RedirectResponse(
	url: string,
	cacheControl: string,
	extra?: Record<string, string>,
): Response {
	return new Response(null, {
		status: 302,
		headers: {
			Location: url,
			"Cache-Control": cacheControl,
			"X-Content-Type-Options": "nosniff",
			...extra,
		},
	});
}

export function resetR2OffloadForTest() {
	uploaded.clear();
	inflight.clear();
}
