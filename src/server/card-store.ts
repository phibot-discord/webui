import { createCipheriv, createHash, createHmac } from "node:crypto";
import { cfFail, cfFetch } from "./cf-fetch";
import { logger } from "./logger";
import { type CardLinkConfig, cardLinkConfig } from "./r2-base";
import { amzDate, presignV4 } from "./sigv4";

const CARD_LINK_EXPIRES_SEC = 21600;
const WORKER_OP_EXPIRES_SEC = 120;
const LOOKUP_TIMEOUT_MS = 4_000;
const READ_TIMEOUT_MS = 10_000;
const STORE_TIMEOUT_MS = 15_000;
const PURGE_TIMEOUT_MS = 10_000;

let cachedSecret = "";
let cachedPathKey: Buffer | undefined;

function pathKeyFor(secret: string): Buffer {
	if (cachedPathKey && cachedSecret === secret) return cachedPathKey;
	const key = createHash("sha256").update(`phi-card-path\n${secret}`).digest();
	cachedSecret = secret;
	cachedPathKey = key;
	return key;
}

export function sealCardKey(key: string, secret: string): string {
	const aesKey = pathKeyFor(secret);
	const nonce = createHmac("sha256", aesKey)
		.update(key)
		.digest()
		.subarray(0, 12);
	const cipher = createCipheriv("aes-256-gcm", aesKey, nonce);
	const encrypted = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]);
	const tag = cipher.getAuthTag();
	return Buffer.concat([nonce, encrypted, tag]).toString("base64url");
}

function roundToUtcHour(now: Date): Date {
	return new Date(
		Date.UTC(
			now.getUTCFullYear(),
			now.getUTCMonth(),
			now.getUTCDate(),
			now.getUTCHours(),
		),
	);
}

function attachmentDisposition(filename: string): string {
	const safe = filename.replace(/["\\\r\n]+/g, "_");
	return `attachment; filename="${safe}"`;
}

function signWorkerPath(
	cfg: CardLinkConfig,
	method: string,
	route: "c" | "l" | "p",
	key: string,
	opts: {
		baseUrl?: string;
		query?: Record<string, string>;
		now: Date;
		expiresSec: number;
	},
): string {
	const base = new URL(opts.baseUrl || cfg.base);
	const path = `/${route}/${sealCardKey(key, cfg.keySecret)}`;
	const signed = presignV4({
		method,
		host: base.host,
		path,
		query: opts.query,
		region: "auto",
		service: "s3",
		accessKeyId: cfg.keyId,
		secretAccessKey: cfg.keySecret,
		amzDate: amzDate(opts.now),
		expiresSec: opts.expiresSec,
	});
	return `${base.origin}${path}?${signed}`;
}

export function cardLink(
	key: string,
	opts: {
		cacheControl?: string;
		filename?: string;
		expiresSec?: number;
		now?: Date;
	} = {},
	cfg = cardLinkConfig(),
): string | undefined {
	if (!cfg) return undefined;
	const query: Record<string, string> = {};
	if (opts.cacheControl) query["response-cache-control"] = opts.cacheControl;
	if (opts.filename) {
		query["response-content-disposition"] = attachmentDisposition(
			opts.filename,
		);
	}
	return signWorkerPath(cfg, "GET", "c", key, {
		query,
		now: roundToUtcHour(opts.now ?? new Date()),
		expiresSec: opts.expiresSec ?? CARD_LINK_EXPIRES_SEC,
	});
}

export function cardWorkerOpUrl(
	route: "c" | "l" | "p",
	method: string,
	key: string,
	opts: {
		query?: Record<string, string>;
		keep?: string;
		now?: Date;
		expiresSec?: number;
	} = {},
	cfg = cardLinkConfig(),
): string | undefined {
	if (!cfg) return undefined;
	const query: Record<string, string> = { ...opts.query };
	if (opts.keep) query.keep = sealCardKey(opts.keep, cfg.keySecret);
	return signWorkerPath(cfg, method, route, key, {
		baseUrl: cfg.opsBase || cfg.base,
		query,
		now: opts.now ?? new Date(),
		expiresSec: opts.expiresSec ?? WORKER_OP_EXPIRES_SEC,
	});
}

export type CardLookupState = "stored" | "absent" | "unknown";

export async function lookupCardObject(
	key: string,
	cfg = cardLinkConfig(),
): Promise<CardLookupState> {
	const url = cardWorkerOpUrl("l", "GET", key, {}, cfg);
	if (!url) return "unknown";
	try {
		const res = await cfFetch(url, { timeoutMs: LOOKUP_TIMEOUT_MS });
		if (!res.ok) {
			logger.warn(`card worker lookup ${res.status}`);
			return "unknown";
		}
		const body = (await res.json()) as { card?: unknown };
		return body?.card ? "stored" : "absent";
	} catch (err) {
		logger.warn(
			`card worker lookup failed: ${err instanceof Error ? err.message : err}`,
		);
		return "unknown";
	}
}

export async function readCardObject(
	key: string,
	cfg = cardLinkConfig(),
): Promise<Buffer | undefined> {
	const url = cardWorkerOpUrl("c", "GET", key, {}, cfg);
	if (!url) return undefined;
	try {
		const res = await cfFetch(url, { timeoutMs: READ_TIMEOUT_MS });
		if (res.ok) return Buffer.from(await res.arrayBuffer());
		if (res.status === 404) return undefined;
		logger.warn(`card worker get ${res.status}`);
		return undefined;
	} catch (err) {
		logger.warn(
			`card worker get failed: ${err instanceof Error ? err.message : err}`,
		);
		return undefined;
	}
}

export function partialCardR2Key(key: string): string | undefined {
	return key.startsWith("cards/")
		? `cards-partial/${key.slice("cards/".length)}`
		: undefined;
}

export async function storeCardObject(
	key: string,
	body: Buffer,
	contentType: string,
	opts: {
		cacheControl?: string;
		background?: boolean;
		timeoutMs?: number;
	} = {},
	cfg = cardLinkConfig(),
): Promise<void> {
	const query: Record<string, string> = { "x-content-type": contentType };
	if (opts.cacheControl) query["x-cache-control"] = opts.cacheControl;
	const url = cardWorkerOpUrl("c", "PUT", key, { query }, cfg);
	if (!url) throw new Error("Card worker is not configured");
	const res = await cfFetch(url, {
		method: "PUT",
		headers: { "Content-Type": contentType },
		body,
		background: opts.background,
		timeoutMs: opts.timeoutMs ?? STORE_TIMEOUT_MS,
	});
	if (!res.ok) await cfFail(res, `card worker PUT ${key}`);
}

export async function purgeCardPrefix(
	prefix: string,
	keep?: string,
	cfg = cardLinkConfig(),
): Promise<number> {
	const url = cardWorkerOpUrl("p", "DELETE", prefix, { keep }, cfg);
	if (!url) return 0;
	const res = await cfFetch(url, {
		method: "DELETE",
		background: true,
		timeoutMs: PURGE_TIMEOUT_MS,
	});
	if (!res.ok) await cfFail(res, `card worker DELETE ${prefix}`);
	const data = (await res.json().catch(() => ({}))) as { deleted?: number };
	return typeof data.deleted === "number" ? data.deleted : 0;
}
