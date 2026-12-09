import { createHash } from "node:crypto";
import type { PhiraChart } from "@/lib/phira-account";
import { evictOldest, evictToBudget } from "@/phi/lib/lru";
import { runInBackground } from "./background";
import { cfFetch } from "./cf-fetch";
import { logger } from "./logger";
import {
	putR2Object,
	type R2Config,
	r2Config,
	r2WriteReady,
	readPrivateR2Object,
} from "./r2";

export const PHIRA_R2_PREFIX = "phira-cache";
const READ_TIMEOUT_MS = 10_000;
const WRITE_TIMEOUT_MS = 15_000;

export type PhiraR2Store = {
	read: (key: string) => Promise<Buffer | undefined>;
	write: (key: string, body: Buffer, contentType: string) => Promise<void>;
};

const inflightReads = new Map<string, Promise<Buffer | undefined>>();
const inflightWrites = new Map<string, Promise<boolean>>();
const pendingWrites = new Set<Promise<unknown>>();
const knownStored = new Set<string>();
const KNOWN_STORED_MAX = 2_000;
const knownMissing = new Map<string, number>();
const KNOWN_MISSING_TTL_MS = 5 * 60_000;
const KNOWN_MISSING_MAX = 2_000;

function rememberStoredKey(key: string) {
	knownMissing.delete(key);
	knownStored.delete(key);
	knownStored.add(key);
	while (knownStored.size > KNOWN_STORED_MAX) {
		const oldest = knownStored.values().next().value;
		if (oldest === undefined) break;
		knownStored.delete(oldest);
	}
}

function isKnownMissing(key: string): boolean {
	const until = knownMissing.get(key);
	if (until == null) return false;
	if (until > Date.now()) return true;
	knownMissing.delete(key);
	return false;
}

function rememberMissingKey(key: string) {
	knownMissing.delete(key);
	knownMissing.set(key, Date.now() + KNOWN_MISSING_TTL_MS);
	evictOldest(knownMissing, KNOWN_MISSING_MAX);
}

export function isPhiraR2Stored(key: string): boolean {
	return knownStored.has(key);
}

const IMAGE_MEM_MAX_BYTES = 16 * 1024 * 1024;
const IMAGE_MEM_SINGLE_MAX = 4 * 1024 * 1024;
const imageMemCache = new Map<string, Buffer>();
let imageMemBytes = 0;

function isCacheableImageKey(key: string): boolean {
	return (
		key.startsWith(`${PHIRA_R2_PREFIX}/img/`) ||
		key.startsWith(`${PHIRA_R2_PREFIX}/suonasi-legacy/`)
	);
}

function readImageMem(key: string): Buffer | undefined {
	const hit = imageMemCache.get(key);
	if (!hit) return undefined;
	imageMemCache.delete(key);
	imageMemCache.set(key, hit);
	return hit;
}

function rememberImageMem(key: string, body: Buffer) {
	if (
		!isCacheableImageKey(key) ||
		!body.byteLength ||
		body.byteLength > IMAGE_MEM_SINGLE_MAX
	) {
		return;
	}
	const prev = imageMemCache.get(key);
	if (prev) imageMemBytes -= prev.byteLength;
	imageMemCache.delete(key);
	imageMemCache.set(key, body);
	imageMemBytes += body.byteLength;
	imageMemBytes = evictToBudget(
		imageMemCache,
		imageMemBytes,
		IMAGE_MEM_MAX_BYTES,
		(buf) => buf.byteLength,
	);
}

export function resetPhiraR2MemCacheForTest() {
	imageMemCache.clear();
	imageMemBytes = 0;
	knownStored.clear();
	knownMissing.clear();
}

export function phiraChartR2Key(chartId: number): string {
	return `${PHIRA_R2_PREFIX}/chart/${chartId}.json`;
}

export function phiraImageR2Key(url: string): string {
	const hash = createHash("sha256").update(url).digest("hex").slice(0, 32);
	return `${PHIRA_R2_PREFIX}/img/${hash}`;
}

function encodeKeyPath(key: string): string {
	return key.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
}

async function readViaPublic(
	cfg: R2Config,
	key: string,
): Promise<Buffer | false | undefined> {
	if (!cfg.publicBase) return undefined;
	const url = `${cfg.publicBase}/${encodeKeyPath(key)}?v=1`;
	try {
		const res = await cfFetch(url, { timeoutMs: READ_TIMEOUT_MS });
		if (res.ok) return Buffer.from(await res.arrayBuffer());
		await res.body?.cancel().catch(() => undefined);
		if (res.status === 404) return false;
		logger.warn(`phira r2 public ${res.status} ${key}`);
		return undefined;
	} catch (err) {
		logger.warn(
			`phira r2 public read failed (${key}): ${err instanceof Error ? err.message : err}`,
		);
		return undefined;
	}
}

async function defaultRead(key: string): Promise<Buffer | undefined> {
	if (isCacheableImageKey(key)) {
		const hot = readImageMem(key);
		if (hot) return hot;
	}
	if (isKnownMissing(key)) return undefined;
	const cfg = r2Config();
	if (!cfg.bucket && !cfg.publicBase) return undefined;
	const existing = inflightReads.get(key);
	if (existing) return existing;

	const job = (async () => {
		if (cfg.publicBase) {
			const pub = await readViaPublic(cfg, key);
			if (Buffer.isBuffer(pub)) {
				rememberStoredKey(key);
				rememberImageMem(key, pub);
				return pub;
			}
			if (pub === false) {
				rememberMissingKey(key);
				return undefined;
			}
		}
		if (r2WriteReady(cfg)) {
			const priv = await readPrivateR2Object(key, cfg);
			if (priv?.byteLength) {
				rememberStoredKey(key);
				rememberImageMem(key, priv);
			} else {
				rememberMissingKey(key);
			}
			return priv;
		}
		return undefined;
	})().finally(() => {
		inflightReads.delete(key);
	});
	inflightReads.set(key, job);
	return job;
}

function defaultWrite(
	key: string,
	body: Buffer,
	contentType: string,
): Promise<boolean> {
	knownMissing.delete(key);
	rememberImageMem(key, body);
	const cfg = r2Config();
	if (!r2WriteReady(cfg)) return Promise.resolve(false);
	const existing = inflightWrites.get(key);
	if (existing) return existing;

	const job = putR2Object(key, body, contentType, {
		cfg,
		background: true,
		timeoutMs: WRITE_TIMEOUT_MS,
	})
		.then(() => {
			rememberStoredKey(key);
			return true;
		})
		.catch((err) => {
			logger.warn(
				`phira r2 put failed (${key}): ${err instanceof Error ? err.message : err}`,
			);
			return false;
		})
		.finally(() => {
			inflightWrites.delete(key);
			pendingWrites.delete(job);
		});
	inflightWrites.set(key, job);
	pendingWrites.add(job);
	runInBackground(job);
	return job;
}

export function readPhiraR2(
	key: string,
	store?: PhiraR2Store,
): Promise<Buffer | undefined> {
	return store ? store.read(key) : defaultRead(key);
}

export function writePhiraR2Verified(
	key: string,
	body: Buffer,
	contentType: string,
	store?: PhiraR2Store,
): Promise<boolean> {
	if (store) {
		const job = store
			.write(key, body, contentType)
			.then(() => true)
			.catch((err) => {
				logger.warn(
					`phira r2 write failed (${key}): ${err instanceof Error ? err.message : err}`,
				);
				return false;
			});
		pendingWrites.add(job);
		job.finally(() => pendingWrites.delete(job));
		return job;
	}
	return defaultWrite(key, body, contentType);
}

export async function writePhiraR2(
	key: string,
	body: Buffer,
	contentType: string,
	store?: PhiraR2Store,
): Promise<void> {
	await writePhiraR2Verified(key, body, contentType, store);
}

export async function waitPhiraR2Writes(): Promise<void> {
	if (!pendingWrites.size) return;
	await Promise.allSettled([...pendingWrites]);
}

export async function readPhiraChartCache(
	chartId: number,
	store?: PhiraR2Store,
): Promise<PhiraChart | null> {
	const buf = await readPhiraR2(phiraChartR2Key(chartId), store);
	if (!buf?.byteLength) return null;
	try {
		const parsed = JSON.parse(buf.toString("utf8")) as Partial<PhiraChart>;
		if (
			parsed &&
			typeof parsed === "object" &&
			Number(parsed.id) === chartId &&
			typeof parsed.name === "string"
		) {
			return parsed as PhiraChart;
		}
	} catch {}
	return null;
}

export function writePhiraChartCache(
	chart: PhiraChart,
	store?: PhiraR2Store,
): Promise<void> {
	const body = Buffer.from(JSON.stringify(chart), "utf8");
	return writePhiraR2(
		phiraChartR2Key(chart.id),
		body,
		"application/json; charset=utf-8",
		store,
	);
}
