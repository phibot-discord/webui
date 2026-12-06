import { createHash } from "node:crypto";
import { PHIRA_COMMUNITY_KINDS } from "@/lib/phira-community";
import { kvKey } from "@/phi/lib/const";
import { evictOldest, evictToBudget } from "@/phi/lib/lru";
import { listAssetPrefix } from "./assets";
import { runInBackground } from "./background";
import { parseCachedHeight } from "./card-image-cache";
import { CARD_KINDS, cardCacheKind } from "./card-kinds";
import {
	type CardLookupState,
	cardLink,
	lookupCardObject,
	partialCardR2Key,
	purgeCardPrefix,
	readCardObject,
	storeCardObject,
} from "./card-store";
import type { KvStore } from "./kv";
import { logger } from "./logger";
import { poolAll } from "./pool";
import {
	deleteR2Object,
	putR2Object,
	r2CacheConfig,
	r2WriteReady,
	readPrivateR2Object,
} from "./r2";
import { cardLinksReady } from "./r2-base";
import { formatExt, formatMime, type RenderFormat } from "./sdk";

const CARD_TTL_MS = 6 * 60 * 60 * 1000;
const CARD_R2_PREFIX = "cards";
const CARD_PARTIAL_PREFIX = "cards-partial";
const DIRECT_STORE_TIMEOUT_MS = 6_000;
const PARTIAL_STORE_TIMEOUT_MS = 4_000;
const PARTIAL_LINK_EXPIRES_SEC = 600;

const pngBufferCache = new Map<string, Buffer>();
const PNG_BUFFER_CACHE_BYTES = 64 * 1024 * 1024;
let pngBufferBytes = 0;
const heightMem = new Map<string, number>();
const HEIGHT_MEM_MAX = 200;

function rememberPng(key: string, bytes: Buffer) {
	const prev = pngBufferCache.get(key);
	if (prev) pngBufferBytes -= prev.byteLength;
	pngBufferCache.delete(key);
	pngBufferCache.set(key, bytes);
	pngBufferBytes += bytes.byteLength;
	pngBufferBytes = evictToBudget(
		pngBufferCache,
		pngBufferBytes,
		PNG_BUFFER_CACHE_BYTES,
		(value) => value.byteLength,
	);
}

function rememberHeightMem(id: string, height: number) {
	heightMem.delete(id);
	heightMem.set(id, height);
	evictOldest(heightMem, HEIGHT_MEM_MAX);
}

export async function readCachedHeight(
	_store: PngStore["store"],
	id: string,
): Promise<number | undefined> {
	return heightMem.get(id);
}

export async function writeCachedHeight(
	_store: PngStore["store"],
	id: string,
	height: number,
): Promise<void> {
	const n = parseCachedHeight(height);
	if (!n) return;
	rememberHeightMem(id, n);
}

export function cardEtag(parts: string[]): string {
	return createHash("sha256")
		.update(parts.join("|"))
		.digest("hex")
		.slice(0, 24);
}

export function cacheKey(kind: string, userId: string, etag: string): string {
	return kvKey("webCard", "png", kind, userId, etag);
}

type PngStore = { store: KvStore };

export type CardSlot = {
	userId: string;
	kind: string;
	version: string;
	variant: string;
	format: RenderFormat;
};

function digest(text: string, hex: number): string {
	return createHash("sha256").update(text).digest("hex").slice(0, hex);
}

function userCardDir(userId: string, prefix = CARD_R2_PREFIX): string {
	return `${prefix}/${userId.replace(/[^\w-]/g, "_")}/`;
}

export function cardR2Keys(slot: CardSlot) {
	const dir = `${userCardDir(slot.userId)}${slot.kind}/`;
	const version = digest(slot.version, 16);
	return {
		dir,
		current: `${dir}${version}-`,
		key: `${dir}${version}-${digest(slot.variant, 32)}.${formatExt(slot.format)}`,
	};
}

export function cardPartialR2Key(slot: CardSlot): string {
	return (
		partialCardR2Key(cardR2Keys(slot).key) ??
		`${userCardDir(slot.userId, CARD_PARTIAL_PREFIX)}${slot.kind}/${digest(slot.variant, 32)}.${formatExt(slot.format)}`
	);
}

export function snapshotR2Key(
	userId: string,
	etag: string,
	ext: string,
): string {
	return `${userCardDir(userId)}snap/${etag}.${ext}`;
}

function cacheReady(): boolean {
	return cardLinksReady() || r2WriteReady(r2CacheConfig());
}

const knownStored = new Map<string, number>();
const KNOWN_STORED_MAX = 4_000;
const pendingWrites = new Map<string, Promise<boolean>>();

function rememberStored(r2Key: string) {
	knownStored.delete(r2Key);
	knownStored.set(r2Key, Date.now() + CARD_TTL_MS);
	evictOldest(knownStored, KNOWN_STORED_MAX);
}

function isKnownStored(r2Key: string): boolean {
	const until = knownStored.get(r2Key);
	if (until == null) return false;
	if (until > Date.now()) return true;
	knownStored.delete(r2Key);
	return false;
}

export async function isRawCardStored(
	r2Key: string,
	opts: { fresh?: boolean } = {},
): Promise<CardLookupState> {
	if (opts.fresh) knownStored.delete(r2Key);
	const inflightWrite = pendingWrites.get(r2Key);
	if (inflightWrite) {
		const ok = await inflightWrite;
		if (ok) return "stored";
		return "absent";
	}
	if (!opts.fresh && isKnownStored(r2Key)) return "stored";
	if (!cardLinksReady()) return "unknown";
	const state = await lookupCardObject(r2Key);
	if (state === "stored") rememberStored(r2Key);
	return state;
}

export async function isCardStored(
	slot: CardSlot,
	opts: { fresh?: boolean } = {},
): Promise<CardLookupState> {
	return isRawCardStored(cardR2Keys(slot).key, opts);
}

export function cardDownloadFilename(kind: string, ext = "jpg"): string {
	return `${kind.replace(/[^\w.-]+/g, "_")}.${ext}`;
}

export function cardFilenameFromCacheKey(key: string, ext = "jpg"): string {
	return cardDownloadFilename(key.split(":")[3] || "card", ext);
}

export type CachedCard = { bytes: Buffer; store: "mem" | "r2" };

export type CardCacheOpts = { durable?: boolean; slot?: CardSlot };

export async function readCachedPng(
	key: string,
	opts: CardCacheOpts = {},
): Promise<CachedCard | undefined> {
	const hot = pngBufferCache.get(key);
	if (hot) {
		rememberPng(key, hot);
		return { bytes: hot, store: "mem" };
	}
	if (opts.durable === false || !opts.slot || !cacheReady()) return undefined;
	const r2Key = cardR2Keys(opts.slot).key;
	const buf = cardLinksReady()
		? await readCardObject(r2Key)
		: await readPrivateR2Object(r2Key, r2CacheConfig());
	if (!buf?.byteLength) return undefined;
	rememberStored(r2Key);
	rememberPng(key, buf);
	return { bytes: buf, store: "r2" };
}

async function deleteCardKeys(prefix: string, keep?: string) {
	if (cardLinksReady()) return purgeCardPrefix(prefix, keep);
	const cfg = r2CacheConfig();
	const keys = (await listAssetPrefix(prefix, cfg))
		.map((f) => f.key)
		.filter((k) => !keep || !k.startsWith(keep));
	await poolAll(keys, 8, (k) => deleteR2Object(k, cfg));
	return keys.length;
}

async function persistPng(
	key: string,
	bytes: Buffer,
	slot: CardSlot | undefined,
	opts: { background?: boolean; timeoutMs?: number } = {},
): Promise<boolean> {
	try {
		if (!slot || !cacheReady()) return false;
		const at = cardR2Keys(slot);
		if (cardLinksReady()) {
			await storeCardObject(at.key, bytes, formatMime(slot.format), {
				background: opts.background ?? true,
				timeoutMs: opts.timeoutMs,
			});
		} else {
			await putR2Object(at.key, bytes, formatMime(slot.format), {
				contentDisposition: `attachment; filename="${cardFilenameFromCacheKey(key, formatExt(slot.format))}"`,
				background: opts.background ?? true,
				cfg: r2CacheConfig(),
			});
		}
		rememberStored(at.key);
		return true;
	} catch (err) {
		logger.warn(
			`card cache write skipped: ${err instanceof Error ? err.message : err}`,
		);
		return false;
	}
}

async function raceTimeout(
	job: Promise<boolean>,
	timeoutMs: number,
): Promise<boolean> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			job,
			new Promise<boolean>((resolve) => {
				timer = setTimeout(() => resolve(false), timeoutMs);
			}),
		]);
	} finally {
		if (timer !== undefined) clearTimeout(timer);
	}
}

function enqueuePersist(
	key: string,
	bytes: Buffer,
	slot: CardSlot,
	opts: { background?: boolean; timeoutMs?: number } = {},
): Promise<boolean> {
	const r2Key = cardR2Keys(slot).key;
	const existing = pendingWrites.get(r2Key);
	if (existing) return existing;
	const job = persistPng(key, bytes, slot, opts).finally(() => {
		if (pendingWrites.get(r2Key) === job) pendingWrites.delete(r2Key);
	});
	pendingWrites.set(r2Key, job);
	runInBackground(job);
	return job;
}

export async function writeCachedPng(
	key: string,
	bytes: Buffer,
	opts: CardCacheOpts = {},
): Promise<void> {
	rememberPng(key, bytes);
	if (opts.durable === false || !opts.slot || !cacheReady()) return;
	void enqueuePersist(key, bytes, opts.slot);
}

export async function awaitStoreCard(
	key: string,
	bytes: Buffer,
	slot: CardSlot,
	timeoutMs = DIRECT_STORE_TIMEOUT_MS,
): Promise<boolean> {
	rememberPng(key, bytes);
	if (!cacheReady()) return false;
	const job = enqueuePersist(key, bytes, slot, {
		background: false,
		timeoutMs,
	});
	return raceTimeout(job, timeoutMs);
}

export async function storeRawCard(
	r2Key: string,
	bytes: Buffer,
	mime: string,
	timeoutMs = DIRECT_STORE_TIMEOUT_MS,
): Promise<boolean> {
	if (!cardLinksReady()) return false;
	const existing = pendingWrites.get(r2Key);
	if (existing) return raceTimeout(existing, timeoutMs);
	const job = (async () => {
		try {
			await storeCardObject(r2Key, bytes, mime, {
				background: false,
				timeoutMs,
			});
			rememberStored(r2Key);
			return true;
		} catch (err) {
			logger.warn(
				`card cache write skipped: ${err instanceof Error ? err.message : err}`,
			);
			return false;
		}
	})().finally(() => {
		if (pendingWrites.get(r2Key) === job) pendingWrites.delete(r2Key);
	});
	pendingWrites.set(r2Key, job);
	runInBackground(job);
	return raceTimeout(job, timeoutMs);
}

export async function storePartialCard(
	slot: CardSlot,
	bytes: Buffer,
	mime: string,
	filename: string,
	timeoutMs = PARTIAL_STORE_TIMEOUT_MS,
): Promise<{ link: string; downloadLink?: string } | undefined> {
	if (!cardLinksReady()) return undefined;
	const r2Key = cardPartialR2Key(slot);
	try {
		await storeCardObject(r2Key, bytes, mime, {
			cacheControl: "private, no-store",
			background: true,
			timeoutMs,
		});
	} catch (err) {
		logger.warn(
			`partial card write skipped: ${err instanceof Error ? err.message : err}`,
		);
		return undefined;
	}
	const link = cardLink(r2Key, {
		cacheControl: "private, no-store",
		expiresSec: PARTIAL_LINK_EXPIRES_SEC,
	});
	if (!link) return undefined;
	const downloadLink = cardLink(r2Key, {
		cacheControl: "private, no-store",
		filename,
		expiresSec: PARTIAL_LINK_EXPIRES_SEC,
	});
	return { link, downloadLink };
}

export function resetCardCacheForTest() {
	pngBufferCache.clear();
	pngBufferBytes = 0;
	heightMem.clear();
	knownStored.clear();
	pendingWrites.clear();
}

export async function dropUserCards(userId: string): Promise<void> {
	const dir = userCardDir(userId);
	const partialDir = userCardDir(userId, CARD_PARTIAL_PREFIX);
	const phiraPrefix = `${dir}phira-`;
	for (const k of knownStored.keys()) {
		if (k.startsWith(dir) && !k.startsWith(phiraPrefix)) knownStored.delete(k);
	}
	if (!cacheReady()) return;
	try {
		const kinds = [...new Set(CARD_KINDS.map((kind) => cardCacheKind(kind)))];
		const dirs = [
			...kinds.map((kind) => `${dir}${kind}/`),
			`${dir}snap/`,
			...kinds.map((kind) => `${partialDir}${kind}/`),
		];
		await poolAll(dirs, 4, async (d) => {
			await deleteCardKeys(d);
		});
	} catch (err) {
		logger.warn(
			`card cache drop skipped: ${err instanceof Error ? err.message : err}`,
		);
	}
}

export async function dropUserPhiraCards(userId: string): Promise<void> {
	const dir = userCardDir(userId);
	const partialDir = userCardDir(userId, CARD_PARTIAL_PREFIX);
	const prefix = `${dir}phira-`;
	const communityPrefix = `${dir}phira-community-`;
	for (const k of knownStored.keys()) {
		if (k.startsWith(prefix) && !k.startsWith(communityPrefix))
			knownStored.delete(k);
	}
	if (!cacheReady()) return;
	try {
		const kinds = [
			...new Set(CARD_KINDS.map((kind) => `phira-${cardCacheKind(kind)}`)),
		];
		const dirs = [
			...kinds.map((kind) => `${dir}${kind}/`),
			...kinds.map((kind) => `${partialDir}${kind}/`),
		];
		await poolAll(dirs, 4, async (d) => {
			await deleteCardKeys(d);
		});
	} catch (err) {
		logger.warn(
			`phira card cache drop skipped: ${err instanceof Error ? err.message : err}`,
		);
	}
}

export async function dropUserPhiraCommunityCards(
	userId: string,
): Promise<void> {
	const dir = userCardDir(userId);
	const partialDir = userCardDir(userId, CARD_PARTIAL_PREFIX);
	const prefix = `${dir}phira-community-`;
	for (const k of knownStored.keys()) {
		if (k.startsWith(prefix)) knownStored.delete(k);
	}
	if (!cacheReady()) return;
	try {
		const kinds = [
			...new Set(
				PHIRA_COMMUNITY_KINDS.map(
					(kind) => `phira-community-${cardCacheKind(kind)}`,
				),
			),
		];
		const dirs = [
			...kinds.map((kind) => `${dir}${kind}/`),
			...kinds.map((kind) => `${partialDir}${kind}/`),
		];
		await poolAll(dirs, 4, async (d) => {
			await deleteCardKeys(d);
		});
	} catch (err) {
		logger.warn(
			`phira community card cache drop skipped: ${err instanceof Error ? err.message : err}`,
		);
	}
}
