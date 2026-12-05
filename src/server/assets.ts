import { createHash } from "node:crypto";
import {
	type AssetFile,
	LINKED_PREFIXES,
	PUBLIC_ASSET_PREFIXES,
	readAssetPage,
} from "@/lib/assets";
import { runInBackground } from "./background";
import { cfFetch } from "./cf-fetch";
import { logger } from "./logger";
import {
	listRequest,
	objectRequest,
	type R2Config,
	r2Config,
	r2WriteReady,
} from "./r2-base";
import { parseS3List } from "./r2-s3";
import { withTimeout } from "./render-lock";

const LIST_TTL_MS = 5 * 60 * 1000;
const LIST_PAGE_CAP = 100;
const LIST_MAX = 50_000;

type Listing = {
	files: AssetFile[];
	byKey: ReadonlyMap<string, AssetFile>;
	linked?: AssetFile[];
};

let cached: (Listing & { at: number }) | undefined;
let listing: Promise<Listing> | undefined;

export async function listAssetPrefix(
	prefix: string,
	cfg: R2Config,
): Promise<AssetFile[]> {
	const files: AssetFile[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < LIST_PAGE_CAP && files.length < LIST_MAX; page++) {
		const req = listRequest(cfg, prefix, cursor);
		const res = await cfFetch(req.url, { headers: req.headers });
		if (!res.ok) {
			logger.warn(`r2 list ${res.status} ${prefix}`);
			throw new Error(`r2 list ${res.status}`);
		}
		const parsed = readAssetPage(
			cfg.s3 ? parseS3List(await res.text()) : await res.json(),
			(key) => key.startsWith(prefix) && key !== prefix,
		);
		files.push(...parsed.files);
		if (!parsed.cursor) return files;
		cursor = parsed.cursor;
	}
	return files;
}

const ASSET_INDEX_KEY = "_sync/assets-index.json";

function parseIndexList(raw: unknown): AssetFile[] | undefined {
	if (!Array.isArray(raw)) return undefined;
	const out: AssetFile[] = [];
	for (const item of raw) {
		if (!item || typeof item !== "object") return undefined;
		const r = item as Record<string, unknown>;
		if (typeof r.key !== "string" || typeof r.size !== "number")
			return undefined;
		out.push({
			key: r.key,
			size: r.size,
			...(typeof r.v === "string" ? { v: r.v } : {}),
		});
	}
	return out;
}

async function readPrebuiltIndex(
	cfg: R2Config,
): Promise<{ files: AssetFile[]; linked?: AssetFile[] } | undefined> {
	try {
		const req = objectRequest(cfg, "GET", ASSET_INDEX_KEY);
		const res = await cfFetch(req.url, {
			headers: req.headers,
			timeoutMs: 4_000,
		});
		if (!res.ok) {
			await res.body?.cancel().catch(() => undefined);
			return undefined;
		}
		const body = (await res.json()) as { files?: unknown; linked?: unknown };
		const files = parseIndexList(body?.files);
		if (!files || files.length === 0 || files.length >= LIST_MAX) {
			return undefined;
		}
		const linked =
			body?.linked !== undefined ? parseIndexList(body.linked) : undefined;
		return { files, ...(linked ? { linked } : {}) };
	} catch {
		return undefined;
	}
}

function relist(cfg: R2Config): Promise<Listing> {
	listing ??= (async () => {
		const prebuilt = await readPrebuiltIndex(cfg);
		const all = prebuilt
			? prebuilt.files
			: (
					await Promise.all(
						PUBLIC_ASSET_PREFIXES.map((prefix) => listAssetPrefix(prefix, cfg)),
					)
				)
					.flat()
					.sort((a, b) => a.key.localeCompare(b.key));
		if (all.length > LIST_MAX)
			logger.warn(`asset listing cut: ${all.length} keys, showing ${LIST_MAX}`);
		cached = {
			at: Date.now(),
			files: all.slice(0, LIST_MAX),
			byKey: new Map(all.map((file) => [file.key, file])),
			linked: prebuilt?.linked,
		};
		return cached;
	})().finally(() => {
		listing = undefined;
	});
	return listing;
}

function listed(fresh = false): Promise<Listing> {
	if (cached && Date.now() - cached.at < LIST_TTL_MS) {
		return Promise.resolve(cached);
	}
	const cfg = r2Config();
	if (!r2WriteReady(cfg)) return Promise.reject(new Error("r2 unavailable"));
	const job = relist(cfg);
	if (!cached || fresh) return job;
	runInBackground(job, (err) =>
		logger.warn(
			`asset listing kept: ${err instanceof Error ? err.message : err}`,
		),
	);
	return Promise.resolve(cached);
}

const serializedByFiles = new WeakMap<
	AssetFile[],
	{ base: string; json: string; etag: string }
>();

export async function listPublicAssetsPayload(
	base: string,
): Promise<{ json: string; etag: string }> {
	const files = await listPublicAssets();
	const hit = serializedByFiles.get(files);
	if (hit && hit.base === base) return { json: hit.json, etag: hit.etag };
	const json = JSON.stringify({ base, files });
	const etag = createHash("sha256").update(json).digest("hex").slice(0, 16);
	serializedByFiles.set(files, { base, json, etag });
	return { json, etag };
}

export function listPublicAssets(): Promise<AssetFile[]> {
	return listed().then((l) => l.files);
}

export function publicFiles(): Promise<ReadonlyMap<string, AssetFile>> {
	return listed().then((l) => l.byKey);
}

const VERSIONS_TTL_MS = 30 * 60 * 1000;
let versions = new Map<string, string>();
let versionsAt = 0;
let versionsLoaded = false;
let versionsJob: Promise<void> | undefined;

async function loadVersions(): Promise<void> {
	const cfg = r2Config();
	if (!r2WriteReady(cfg)) return;
	const current = await listed(true);
	const linked =
		current.linked ??
		(
			await Promise.all(
				LINKED_PREFIXES.map((prefix) => listAssetPrefix(prefix, cfg)),
			)
		).flat();
	const next = new Map<string, string>();
	for (const file of [...current.byKey.values(), ...linked]) {
		if (file.v) next.set(file.key, file.v);
	}
	versions = next;
	versionsAt = Date.now();
	versionsLoaded = true;
}

export function ensureAssetVersions(): Promise<void> {
	if (versionsAt && Date.now() - versionsAt < VERSIONS_TTL_MS) {
		return Promise.resolve();
	}
	if (versionsJob) return versionsLoaded ? Promise.resolve() : versionsJob;
	const job = refreshVersions();
	if (!versionsLoaded) return job;
	runInBackground(job);
	return Promise.resolve();
}

function refreshVersions(): Promise<void> {
	const job = loadVersions()
		.catch((err) => {
			logger.warn(
				`asset versions skipped: ${err instanceof Error ? err.message : err}`,
			);
			versionsAt = Date.now() - VERSIONS_TTL_MS + 60_000;
		})
		.finally(() => {
			if (versionsJob === job) versionsJob = undefined;
		});
	versionsJob = job;
	return job;
}

export function assetVersion(key: string): string | undefined {
	void ensureAssetVersions();
	return versions.get(key);
}

export function setAssetVersionsForTest(map: Map<string, string>) {
	versions = map;
	versionsAt = Date.now();
	versionsLoaded = true;
}

const COLD_WAIT_MS = 2000;
let coldUntil = 0;

export async function versionsSettled(): Promise<void> {
	if (versionsLoaded) return;
	coldUntil ||= Date.now() + COLD_WAIT_MS;
	const left = coldUntil - Date.now();
	if (left <= 0) return;
	await withTimeout(ensureAssetVersions(), left, "asset versions").catch(
		() => undefined,
	);
}
