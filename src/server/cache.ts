import { createHash } from "node:crypto";
import { kvKey } from "@/phi/lib/const";
import { evictOldest, evictToBudget } from "@/phi/lib/lru";
import { listAssetPrefix } from "./assets";
import { runInBackground } from "./background";
import { parseCachedHeight } from "./card-image-cache";
import { CARD_KINDS, cardCacheKind } from "./card-kinds";
import {
	type CardLookupState,
	lookupCardObject,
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
/** In the private cache bucket (r2CacheConfig), which expires everything 7 days after it is written */
const CARD_R2_PREFIX = "cards";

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

function heightCacheKey(id: string) {
	return kvKey("cardHeight", id);
}

export async function readCachedHeight(
	store: PngStore["store"],
	id: string,
): Promise<number | undefined> {
	const hot = heightMem.get(id);
	if (hot) return hot;
	try {
		const n = parseCachedHeight(await store.get(heightCacheKey(id)));
		if (n) rememberHeightMem(id, n);
		return n;
	} catch (err) {
		logger.warn(
			`height cache read skipped: ${err instanceof Error ? err.message : err}`,
		);
		return undefined;
	}
}

async function persistHeight(
	store: PngStore["store"],
	id: string,
	height: number,
) {
	try {
		await store.set(heightCacheKey(id), String(height), {
			ttlMs: CARD_TTL_MS,
			background: true,
		});
	} catch (err) {
		logger.warn(
			`height cache write skipped: ${err instanceof Error ? err.message : err}`,
		);
	}
}

export async function writeCachedHeight(
	store: PngStore["store"],
	id: string,
	height: number,
): Promise<void> {
	const n = parseCachedHeight(height);
	if (!n) return;
	rememberHeightMem(id, n);
	runInBackground(persistHeight(store, id, n));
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

/** One card as R2 files it: `version` changes when it goes stale, `variant` covers what a user picks */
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

function userCardDir(userId: string): string {
	return `${CARD_R2_PREFIX}/${userId.replace(/[^\w-]/g, "_")}/`;
}

/** `cards/<user>/<kind>/<version>-<variant>.<ext>`: a user's cards share a folder, a kind's current files a prefix */
export function cardR2Keys(slot: CardSlot) {
	const dir = `${userCardDir(slot.userId)}${slot.kind}/`;
	const version = digest(slot.version, 16);
	return {
		dir,
		current: `${dir}${version}-`,
		key: `${dir}${version}-${digest(slot.variant, 32)}.${formatExt(slot.format)}`,
	};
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

/** Checks whether a card is stored in R2 via memory memo or `cards-worker` HEAD without transferring image bytes */
export async function isCardStored(
	slot: CardSlot,
	opts: { fresh?: boolean } = {},
): Promise<CardLookupState> {
	const r2Key = cardR2Keys(slot).key;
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

export function cardDownloadFilename(kind: string, ext = "jpg"): string {
	return `${kind.replace(/[^\w.-]+/g, "_")}.${ext}`;
}

export function cardFilenameFromCacheKey(key: string, ext = "jpg"): string {
	return cardDownloadFilename(key.split(":")[3] || "card", ext);
}

export type CachedCard = { bytes: Buffer; store: "mem" | "r2" };

/** `slot` places the card in R2; without one, or without R2, only memory holds it */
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

const cleanedDirs = new Map<string, string>();
const CLEANED_MAX = 4_000;

async function deleteCardKeys(prefix: string, keep?: string) {
	if (cardLinksReady()) return purgeCardPrefix(prefix, keep);
	const cfg = r2CacheConfig();
	const keys = (await listAssetPrefix(prefix, cfg))
		.map((f) => f.key)
		.filter((k) => !keep || !k.startsWith(keep));
	await poolAll(keys, 8, (k) => deleteR2Object(k, cfg));
	return keys.length;
}

/** Every file in the kind's folder that is not of the current version: the new card replaces them */
async function dropStaleCards(dir: string, current: string) {
	if (cleanedDirs.get(dir) === current) return;
	const removed = await deleteCardKeys(dir, current);
	cleanedDirs.delete(dir);
	cleanedDirs.set(dir, current);
	evictOldest(cleanedDirs, CLEANED_MAX);
	if (removed) logger.info(`card cache: ${removed} stale removed`);
}

async function persistPng(
	key: string,
	bytes: Buffer,
	slot: CardSlot | undefined,
): Promise<boolean> {
	try {
		if (!slot || !cacheReady()) return false;
		const at = cardR2Keys(slot);
		if (cardLinksReady()) {
			await storeCardObject(at.key, bytes, formatMime(slot.format), {
				background: true,
			});
		} else {
			await putR2Object(at.key, bytes, formatMime(slot.format), {
				contentDisposition: `attachment; filename="${cardFilenameFromCacheKey(key, formatExt(slot.format))}"`,
				background: true,
				cfg: r2CacheConfig(),
			});
		}
		rememberStored(at.key);
		runInBackground(
			dropStaleCards(at.dir, at.current).catch((err) => {
				logger.warn(
					`card cache sweep skipped: ${err instanceof Error ? err.message : err}`,
				);
			}),
		);
		return true;
	} catch (err) {
		logger.warn(
			`card cache write skipped: ${err instanceof Error ? err.message : err}`,
		);
		return false;
	}
}

export async function writeCachedPng(
	key: string,
	bytes: Buffer,
	opts: CardCacheOpts = {},
): Promise<void> {
	rememberPng(key, bytes);
	if (opts.durable === false || !opts.slot || !cacheReady()) return;
	const r2Key = cardR2Keys(opts.slot).key;
	const job = persistPng(key, bytes, opts.slot).finally(() => {
		if (pendingWrites.get(r2Key) === job) pendingWrites.delete(r2Key);
	});
	pendingWrites.set(r2Key, job);
	runInBackground(job);
}

export function resetCardCacheForTest() {
	pngBufferCache.clear();
	pngBufferBytes = 0;
	heightMem.clear();
	cleanedDirs.clear();
	knownStored.clear();
	pendingWrites.clear();
}

/** After a cache bypass the new epoch keys every card apart, in memory too; this frees the old ones in R2 early */
export async function dropUserCards(userId: string): Promise<void> {
	const dir = userCardDir(userId);
	for (const k of knownStored.keys()) {
		if (k.startsWith(dir)) knownStored.delete(k);
	}
	for (const k of cleanedDirs.keys()) {
		if (k.startsWith(dir)) cleanedDirs.delete(k);
	}
	if (!cacheReady()) return;
	try {
		await deleteCardKeys(dir);
	} catch (err) {
		logger.warn(
			`card cache drop skipped: ${err instanceof Error ? err.message : err}`,
		);
	}
}

/** Drops only the user's cached Phira cards (`cards/<user>/phira-*`) without touching Phigros cards */
export async function dropUserPhiraCards(userId: string): Promise<void> {
	const dir = userCardDir(userId);
	const prefix = `${dir}phira-`;
	for (const k of knownStored.keys()) {
		if (k.startsWith(prefix)) knownStored.delete(k);
	}
	for (const k of cleanedDirs.keys()) {
		if (k.startsWith(prefix)) cleanedDirs.delete(k);
	}
	if (!cacheReady()) return;
	try {
		if (cardLinksReady()) {
			const dirs = [
				...new Set(
					CARD_KINDS.map((kind) => `${dir}phira-${cardCacheKind(kind)}/`),
				),
			];
			await poolAll(dirs, 4, async (d) => {
				await purgeCardPrefix(d);
			});
		} else {
			await deleteCardKeys(prefix);
		}
	} catch (err) {
		logger.warn(
			`phira card cache drop skipped: ${err instanceof Error ? err.message : err}`,
		);
	}
}

const PHIRA_COMMUNITY_CACHE_KINDS = ["b30", "x30", "fc30"] as const;

/** Drops only the user's cached Phira Community cards (`cards/<user>/phira-community-*`) */
export async function dropUserPhiraCommunityCards(
	userId: string,
): Promise<void> {
	const dir = userCardDir(userId);
	const prefix = `${dir}phira-community-`;
	for (const k of knownStored.keys()) {
		if (k.startsWith(prefix)) knownStored.delete(k);
	}
	for (const k of cleanedDirs.keys()) {
		if (k.startsWith(prefix)) cleanedDirs.delete(k);
	}
	if (!cacheReady()) return;
	try {
		if (cardLinksReady()) {
			const dirs = PHIRA_COMMUNITY_CACHE_KINDS.map(
				(kind) => `${dir}phira-community-${cardCacheKind(kind)}/`,
			);
			await poolAll(dirs, 4, async (d) => {
				await purgeCardPrefix(d);
			});
		} else {
			await deleteCardKeys(prefix);
		}
	} catch (err) {
		logger.warn(
			`phira community card cache drop skipped: ${err instanceof Error ? err.message : err}`,
		);
	}
}
