import { createHash } from "node:crypto";
import type { PhiraChart } from "@/lib/phira-account";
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
const inflightWrites = new Map<string, Promise<void>>();
const pendingWrites = new Set<Promise<void>>();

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
	// `?v=1` hits Cache Rule 6 (1y edge TTL for 200; 4xx still expires in 60s)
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
	const cfg = r2Config();
	if (!cfg.bucket && !cfg.publicBase) return undefined;
	const existing = inflightReads.get(key);
	if (existing) return existing;

	const job = (async () => {
		if (cfg.publicBase) {
			const pub = await readViaPublic(cfg, key);
			if (Buffer.isBuffer(pub)) return pub;
			if (pub === false) return undefined;
		}
		if (r2WriteReady(cfg)) {
			return readPrivateR2Object(key, cfg);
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
): Promise<void> {
	const cfg = r2Config();
	if (!r2WriteReady(cfg)) return Promise.resolve();
	const existing = inflightWrites.get(key);
	if (existing) return existing;

	const job = putR2Object(key, body, contentType, {
		cfg,
		background: true,
		timeoutMs: WRITE_TIMEOUT_MS,
	})
		.catch((err) => {
			logger.warn(
				`phira r2 put failed (${key}): ${err instanceof Error ? err.message : err}`,
			);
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

export function writePhiraR2(
	key: string,
	body: Buffer,
	contentType: string,
	store?: PhiraR2Store,
): Promise<void> {
	if (store) {
		const job = store.write(key, body, contentType).catch((err) => {
			logger.warn(
				`phira r2 write failed (${key}): ${err instanceof Error ? err.message : err}`,
			);
		});
		pendingWrites.add(job);
		job.finally(() => pendingWrites.delete(job));
		return job;
	}
	return defaultWrite(key, body, contentType);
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
	} catch {
		/* corrupt json, refetch */
	}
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
