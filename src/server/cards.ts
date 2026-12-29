import type { CardStats } from "@/lib/card-stats";
import {
	isPhiLocale,
	type PhiLocale,
	resolvePhiLocale,
} from "@/phi/lib/card-i18n";
import {
	type CardStyle,
	cardStyleTemplate,
	classicCardTemplate,
	isStyledKind,
	parseCardStyle,
} from "@/phi/lib/card-styles";
import { b19Card, infoCard } from "@/phi/lib/cards";
import { cardBackgroundKey } from "@/phi/lib/catalog";
import { saveSourceOf } from "@/phi/lib/cloud-sync";
import type { CardMissing, CardPhase } from "@/phi/lib/external";
import { fCompute } from "@/phi/lib/fcompute";
import {
	buildUpdateCard,
	loadHisb30Snaps,
	loadSaveHistory,
	updateCardImages,
} from "@/phi/lib/history";
import { TtlLru } from "@/phi/lib/lru";
import { getNotes } from "@/phi/lib/notes";
import type { Save } from "@/phi/lib/save";
import { buildSongCard } from "@/phi/lib/song-card";
import {
	type BoundErr,
	getCardEpoch,
	loadBound,
	resolveCardEpoch,
	saveRevision,
} from "./bound";
import {
	awaitStoreCard,
	type CachedCard,
	type CardSlot,
	cacheKey,
	cardDownloadFilename,
	cardEtag,
	cardPartialR2Key,
	cardR2Keys,
	isCardStored,
	readCachedHeight,
	readCachedPng,
	storePartialCard,
	writeCachedHeight,
	writeCachedPng,
} from "./cache";
import { cardBadge } from "./card-badge";
import {
	CARD_DISPLAY,
	cardCacheInput,
	cardCacheParts,
	cardEncodingPart,
	cardSlot,
	RENDER_VERSION,
} from "./card-image-cache";
import {
	type B30Filter,
	type CardKind,
	cardCacheKind,
	clampCount,
	parseB30Filter,
	parseSongLevel,
	type SongLevel,
} from "./card-kinds";
import { dataTimeoutMs, heightInputs, paintTimeoutMs } from "./card-paint-plan";
import { cardLink, readCardObject } from "./card-store";
import { getDataHost } from "./data-host";
import { getHost, type WebHost } from "./host";
import { etagMatches } from "./http";
import { prefetchIlls } from "./ill";
import { logger, withDiscordUid } from "./logger";
import { r2ErrorSince, withR2ErrorScope } from "./r2";
import { cardLinksReady } from "./r2-base";
import { SharedInflight, withTimeout } from "./render-lock";
import { formatExt, formatMime } from "./sdk";
import { foolsPending, loadedLevelsRevision } from "./song-info";

export type { BoundErr } from "./bound";
export {
	type CardKind,
	clampCount,
	isCardKind,
	isPublicKind,
} from "./card-kinds";
export { RENDER_VERSION };

const DISPLAY_MIME = formatMime(CARD_DISPLAY.format);
export const CARD_FILE_EXT = formatExt(CARD_DISPLAY.format);

type RenderOk = {
	bytes: Buffer;
	link?: string;
	downloadLink?: string;
	etag: string;
	mime?: string;
	stats: CardStats;
	transient?: boolean;
	imagesMissing?: boolean;
	notModified?: boolean;
	uiLocale?: PhiLocale;
};

const PEER_WAIT_MS = 60_000;

type CardRenderOpts = {
	count?: number;
	locale?: PhiLocale;
	fallbackLocale?: PhiLocale;
	ifNoneMatch?: string | null;
	showTagAnalysis?: boolean;
	showRecordStats?: boolean;
	stddevExcludeP3?: boolean;
	download?: boolean;
	direct?: boolean;
	linkCacheControl?: string;
	epoch?: string;
	style?: string;
	b30Filter?: B30Filter;
	chart?: string;
	level?: string;
	fresh?: boolean;
	signal?: AbortSignal;
} & PaintHooks;

type PaintHooks = {
	onPaint?: (info: { uiLocale?: PhiLocale }) => void;
	onPhase?: (phase: CardPhase) => void;
};

type PaintEvents = {
	onPaint?: () => void;
	onPhase?: (phase: CardPhase) => void;
};

type CardPrep = {
	started: number;
	data: Awaited<ReturnType<typeof getDataHost>>;
	userId: string;
	kind: CardKind;
	save: Save;
	token: string;
	locale: PhiLocale;
	nnum: number;
	tagOn: boolean;
	statsOn: boolean;
	sdExcludeP3: boolean;
	style: CardStyle;
	b30Filter: B30Filter;
	song?: { chart: string; level: SongLevel };
	notes: Awaited<ReturnType<typeof getNotes>>;
	etag: string;
	key: string;
	heightId: string;
	slot: CardSlot;
	prepMs: number;
	fresh: boolean;
	direct: boolean;
	linkCacheControl: string;
	signal?: AbortSignal;
};

async function prepareCardCache(
	userId: string,
	kind: CardKind,
	opts: CardRenderOpts = {},
): Promise<CardPrep | BoundErr> {
	const started = performance.now();
	const data = await getDataHost();
	const memo = { memo: !opts.fresh };
	const [bound, notes, epoch] = await Promise.all([
		loadBound(data, userId, memo),
		getNotes(data.db, userId),
		getCardEpoch(data.store, userId),
	]);
	if ("error" in bound) return bound;
	const { save, token } = bound;
	const locale = resolvePhiLocale(
		opts.locale,
		notes.locale,
		opts.fallbackLocale,
	);
	const nnum = clampCount(opts.count != null ? String(opts.count) : "33");
	notes.cardBackground = cardBackgroundKey(notes.cardBackground);
	const tagOn = opts.showTagAnalysis ?? notes.showTagAnalysis !== false;
	const statsOn = opts.showRecordStats ?? notes.showRecordStats !== false;
	const sdExcludeP3 =
		kind === "b30" && (opts.stddevExcludeP3 ?? notes.stddevExcludeP3 === true);
	const style = parseCardStyle(
		kind,
		opts.style ?? (isStyledKind(kind) ? notes.cardStyle?.[kind] : undefined),
	);
	const b30Filter: B30Filter =
		kind === "b30" ? parseB30Filter(opts.b30Filter) : "all";
	const song =
		kind === "song"
			? {
					chart: String(opts.chart || "").trim(),
					level: parseSongLevel(opts.level),
				}
			: undefined;
	if (song && (!song.chart || song.chart.length > 200))
		return { error: "unknown_card", status: 404 };
	const cacheKind = cardCacheKind(kind);
	const extra = song
		? `song:${song.chart}:${song.level}:${fCompute.formatDate(new Date(), "YYYY-MM-DD")}`
		: b30Filter !== "all"
			? `filter:${b30Filter}`
			: undefined;
	const cacheInput = cardCacheInput({
		kind: cacheKind,
		userId,
		saveRevision: saveRevision(save),
		locale,
		epoch: resolveCardEpoch(opts.epoch, epoch, userId),
		count: nnum,
		notes,
		tagOn,
		statsOn,
		sdExcludeP3,
		style,
		extra,
		levels: loadedLevelsRevision(),
		source: saveSourceOf(token) === "phibot" ? "phibot" : undefined,
	});
	const etag = cardEtag(
		cardCacheParts(cacheInput, cardEncodingPart(CARD_DISPLAY)),
	);
	return {
		slot: cardSlot(cacheInput, CARD_DISPLAY),
		started,
		data,
		userId,
		kind,
		save,
		token,
		locale,
		nnum,
		tagOn,
		statsOn,
		sdExcludeP3,
		style,
		b30Filter,
		song,
		notes,
		etag,
		key: cacheKey(cacheKind, userId, etag),
		heightId: cardEtag(cardCacheParts(cacheInput, "height")),
		prepMs: Math.round(performance.now() - started),
		fresh: opts.fresh === true,
		direct: opts.direct === true && cardLinksReady(),
		linkCacheControl: opts.linkCacheControl ?? "private, max-age=3600",
		signal: opts.signal,
	};
}

function directLinks(
	prep: CardPrep,
): { link: string; downloadLink?: string } | undefined {
	const r2Key = cardR2Keys(prep.slot).key;
	const link = cardLink(r2Key, { cacheControl: prep.linkCacheControl });
	if (!link) return undefined;
	const downloadLink = cardLink(r2Key, {
		cacheControl: prep.linkCacheControl,
		filename: cardDownloadFilename(prep.kind, CARD_FILE_EXT),
	});
	return { link, downloadLink };
}

function linkResult(
	prep: CardPrep,
	store: "mem" | "r2",
	cacheMs: number,
): RenderOk | undefined {
	const links = directLinks(prep);
	if (!links) return undefined;
	return {
		bytes: Buffer.alloc(0),
		...links,
		etag: prep.etag,
		mime: DISPLAY_MIME,
		stats: {
			cache: "hit",
			store,
			prepMs: prep.prepMs,
			cacheMs,
			totalMs: Math.round(performance.now() - prep.started),
		},
	};
}

function hitResult(prep: CardPrep, hit: CachedCard, cacheMs: number): RenderOk {
	return {
		bytes: hit.bytes,
		etag: prep.etag,
		mime: DISPLAY_MIME,
		stats: {
			cache: "hit",
			store: hit.store,
			prepMs: prep.prepMs,
			cacheMs,
			totalMs: Math.round(performance.now() - prep.started),
		},
	};
}

function heldResult(prep: CardPrep, held: RenderOk, cacheMs: number): RenderOk {
	return {
		...held,
		stats: {
			...held.stats,
			cache: "hit",
			store: "mem",
			prepMs: prep.prepMs,
			cacheMs,
			totalMs: Math.round(performance.now() - prep.started),
		},
	};
}

async function readCachedCard(prep: CardPrep): Promise<RenderOk | undefined> {
	const tCache = performance.now();
	let hit: CachedCard | undefined;
	try {
		hit = await readCachedPng(prep.key, { slot: prep.slot });
	} catch (err) {
		logger.warn(
			`card cache lookup failed, rendering: ${err instanceof Error ? err.message : err}`,
		);
		return;
	}
	const cacheMs = Math.round(performance.now() - tCache);
	if (!hit) return;
	logger.info(`card cache hit ${prep.kind} ${RENDER_VERSION} ${hit.store}`);
	return hitResult(prep, hit, cacheMs);
}

export async function renderCard(
	userId: string,
	kind: CardKind,
	opts: CardRenderOpts = {},
): Promise<RenderOk | BoundErr> {
	return withDiscordUid(userId, () => renderCardFor(userId, kind, opts));
}

async function renderCardFor(
	userId: string,
	kind: CardKind,
	opts: CardRenderOpts = {},
): Promise<RenderOk | BoundErr> {
	const prep = await prepareCardCache(userId, kind, opts);
	if ("error" in prep) return prep;
	const uiLocale = isPhiLocale(prep.notes.locale)
		? prep.notes.locale
		: undefined;
	if (!opts.download && etagMatches(opts.ifNoneMatch, prep.etag)) {
		return {
			bytes: Buffer.alloc(0),
			etag: prep.etag,
			notModified: true,
			uiLocale,
			stats: {
				cache: "hit",
				revalidated: true,
				prepMs: prep.prepMs,
				cacheMs: 0,
				totalMs: Math.round(performance.now() - prep.started),
			},
		};
	}
	const out = await sharedCard(prep, {
		onPaint: opts.onPaint && (() => opts.onPaint?.({ uiLocale })),
		onPhase: opts.onPhase,
	});
	if ("error" in out) return out;
	return { ...out, uiLocale };
}

const inflight = new SharedInflight<RenderOk | BoundErr>();
const HELD_MS = 60_000;
const HELD_MAX_BYTES = 4 * 1024 * 1024;
const heldCards = new TtlLru<RenderOk>(16);

async function sharedCard(
	prep: CardPrep,
	hooks: PaintEvents = {},
): Promise<RenderOk | BoundErr> {
	const tMem = performance.now();
	const hot = await readCachedPng(prep.key, { durable: false });
	if (hot) {
		if (prep.direct) {
			const state = await isCardStored(prep.slot, { fresh: prep.fresh });
			if (state === "stored") {
				const linked = linkResult(
					prep,
					"mem",
					Math.round(performance.now() - tMem),
				);
				if (linked) return linked;
			}
			if (state === "absent") {
				if (await awaitStoreCard(prep.key, hot.bytes, prep.slot)) {
					const linked = linkResult(
						prep,
						"mem",
						Math.round(performance.now() - tMem),
					);
					if (linked) return linked;
				}
			}
		}
		return hitResult(prep, hot, Math.round(performance.now() - tMem));
	}
	if (prep.fresh) heldCards.delete(prep.key);
	const held = heldCards.get(prep.key);
	if (held && (prep.direct || held.bytes.byteLength > 0)) {
		return heldResult(prep, held, Math.round(performance.now() - tMem));
	}
	const tWait = performance.now();
	const { value: out, joined } = await inflight.run(
		prep.key,
		prep.signal,
		(sharedSignal) => lookupOrPaint({ ...prep, signal: sharedSignal }, hooks),
	);
	if (!joined || "error" in out) return out;
	const stats = joinedStats(prep, out.stats, tWait);
	if (out.link && !prep.direct) {
		const filled = out.transient
			? await readCardObject(cardPartialR2Key(prep.slot))
			: (await readCachedPng(prep.key, { slot: prep.slot }))?.bytes;
		if (filled) {
			return {
				...out,
				link: undefined,
				downloadLink: undefined,
				bytes: filled,
				stats,
			};
		}
	}
	if (!out.link && prep.direct && !out.transient) {
		if ((await isCardStored(prep.slot)) === "stored") {
			const linked = linkResult(prep, out.stats.store ?? "r2", stats.cacheMs);
			if (linked) return { ...linked, stats };
		}
	}
	return { ...out, stats };
}

function joinedStats(
	prep: CardPrep,
	theirs: CardStats,
	waitStarted: number,
): CardStats {
	return {
		cache: theirs.cache,
		store: theirs.store,
		shared: true,
		prepMs: prep.prepMs,
		cacheMs: Math.round(performance.now() - waitStarted),
		totalMs: Math.round(performance.now() - prep.started),
	};
}

async function lookupOrPaint(
	prep: CardPrep,
	hooks: PaintEvents,
): Promise<RenderOk | BoundErr> {
	const tCache = performance.now();
	const warmHost = new Promise<void>((resolve) => {
		setImmediate(() => {
			getHost().then(
				() => resolve(),
				() => resolve(),
			);
		});
	});
	if (prep.direct) {
		const state = await isCardStored(prep.slot, { fresh: prep.fresh });
		if (state === "stored") {
			const cacheMs = Math.round(performance.now() - tCache);
			logger.info(`card cache hit ${prep.kind} ${RENDER_VERSION} r2`);
			const linked = linkResult(prep, "r2", cacheMs);
			if (linked) return linked;
		}
	} else {
		const cached = await readCachedCard(prep);
		if (cached) return cached;
	}
	logger.info(`card cache miss ${prep.kind} ${RENDER_VERSION}`);
	const cachedHeight = settleable(
		readCachedHeight(prep.data.store, prep.heightId),
	);
	await warmHost;
	return withR2ErrorScope(() =>
		paintFreshCard(
			prep,
			Math.round(performance.now() - tCache),
			cachedHeight,
			hooks,
		),
	);
}

function renderOpts(
	ms: number,
	inputs: ReturnType<typeof heightInputs>,
	prep: CardPrep,
) {
	const timeout = AbortSignal.timeout(ms);
	return {
		encoding: CARD_DISPLAY,
		...inputs,
		signal: prep.signal ? AbortSignal.any([prep.signal, timeout]) : timeout,
		badge: cardBadge(prep.token, prep.save, prep.locale),
	};
}

type Settleable<T> = { promise: Promise<T>; done: boolean };

function settleable<T>(promise: Promise<T>): Settleable<T> {
	const out: Settleable<T> = { promise, done: false };
	promise.then(
		() => {
			out.done = true;
		},
		() => {
			out.done = true;
		},
	);
	return out;
}

async function paintFreshCard(
	prep: CardPrep,
	cacheMs: number,
	cachedHeight: Settleable<number | undefined>,
	hooks: PaintEvents = {},
): Promise<RenderOk | BoundErr> {
	hooks.onPaint?.();
	try {
		const elapsed = () => performance.now() - prep.started;
		const host = await getHost();
		const tData = performance.now();
		const built = await withTimeout(
			buildCardData(
				host,
				prep,
				Date.now() + PEER_WAIT_MS - (performance.now() - prep.started),
				(waiting) => hooks.onPhase?.(waiting ? "phib19" : "render"),
			),
			dataTimeoutMs(elapsed()),
			`${prep.kind}-data`,
		);
		const dataMs = Math.round(performance.now() - tData);
		if ("error" in built) return built;
		const partial =
			built.data.renderPartial === true || foolsPending(prep.started);
		const height = cachedHeight.done
			? await cachedHeight.promise.catch(() => undefined)
			: undefined;
		const ms = paintTimeoutMs(elapsed());
		if (ms === undefined) throw new Error("no time left to paint");
		let img: Awaited<ReturnType<typeof host.render>>;
		let fellBack = false;
		try {
			img = await withTimeout(
				host.render(
					built.templateId,
					built.data,
					renderOpts(ms, heightInputs(partial, prep.heightId, height), prep),
				),
				ms,
				built.templateId,
			);
		} catch (err) {
			if (built.templateId === built.classicTemplateId) throw err;
			const fallbackMs = paintTimeoutMs(elapsed());
			if (fallbackMs === undefined) throw err;
			logger.error(
				`render ${built.templateId} failed, using classic: ${err instanceof Error ? err.message : err}`,
			);
			fellBack = true;
			img = await withTimeout(
				host.render(
					built.classicTemplateId,
					built.data,
					renderOpts(
						fallbackMs,
						heightInputs(partial, `${prep.heightId}:classic`, undefined),
						prep,
					),
				),
				fallbackMs,
				built.classicTemplateId,
			);
		}
		const holed = img.missingImages !== undefined;
		const transient =
			fellBack ||
			partial ||
			foolsPending(prep.started) ||
			r2ErrorSince(prep.started) ||
			holed;
		const mime = img.mime ?? DISPLAY_MIME;
		let links: { link: string; downloadLink?: string } | undefined;
		if (!transient) {
			if (prep.direct) {
				if (await awaitStoreCard(prep.key, img.bytes, prep.slot)) {
					links = directLinks(prep);
				}
			} else {
				await writeCachedPng(prep.key, img.bytes, { slot: prep.slot });
			}
			if (!height && img.height > 64) {
				await writeCachedHeight(host.store, prep.heightId, img.height);
			}
		} else if (prep.direct) {
			links = await storePartialCard(
				prep.slot,
				img.bytes,
				mime,
				cardDownloadFilename(prep.kind, CARD_FILE_EXT),
			);
		}
		const t = img.timings;
		const extMs = num(built.data.externalMs);
		const missing = transient && !fellBack ? missingOf(built.data.missing) : [];
		const result: RenderOk = {
			bytes: links ? Buffer.alloc(0) : img.bytes,
			...(links ?? {}),
			etag: transient ? `${prep.etag}-p` : prep.etag,
			transient: transient || undefined,
			imagesMissing: holed || undefined,
			mime,
			stats: {
				cache: "miss",
				prepMs: prep.prepMs,
				cacheMs,
				dataMs,
				htmlMs: t?.htmlMs != null ? Math.round(t.htmlMs) : undefined,
				assetsMs: t?.assetsMs != null ? Math.round(t.assetsMs) : undefined,
				measureMs: t?.measureMs != null ? Math.round(t.measureMs) : undefined,
				rasterMs: t?.rasterMs != null ? Math.round(t.rasterMs) : undefined,
				encodeMs: t?.encodeMs != null ? Math.round(t.encodeMs) : undefined,
				paintMs: t?.paintMs != null ? Math.round(t.paintMs) : undefined,
				extMs,
				missing: missing.length ? missing : undefined,
				heightCache: t?.heightCache,
				totalMs: Math.round(performance.now() - prep.started),
			},
		};
		if (holed && img.bytes.byteLength <= HELD_MAX_BYTES) {
			heldCards.set(prep.key, result, HELD_MS);
		}
		return result;
	} catch (err) {
		logger.error(
			`render ${prep.kind}: ${err instanceof Error ? err.message : err}`,
		);
		return { error: "render_failed", status: 504 };
	}
}

function num(v: unknown): number | undefined {
	return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

const MISSING = new Set<CardMissing>([
	"peers",
	"tags",
	"song",
	"stale",
	"empty",
]);

function missingOf(v: unknown): CardMissing[] {
	return Array.isArray(v)
		? v.filter((x): x is CardMissing => MISSING.has(x as CardMissing))
		: [];
}

async function buildCardData(
	host: WebHost,
	prep: CardPrep,
	peerDeadline: number,
	onExternalWait: (waiting: boolean) => void,
): Promise<
	| {
			templateId: string;
			classicTemplateId: string;
			data: Record<string, unknown>;
	  }
	| BoundErr
> {
	const { userId, kind, save, token, nnum, locale, notes, style, song } = prep;
	const catalog = host.catalog;
	const themeKey = notes.theme || "default";
	if (
		kind === "b30" ||
		kind === "x30" ||
		kind === "fc30" ||
		kind === "ap30" ||
		kind === "ct30"
	) {
		const mode =
			kind === "b30" && prep.b30Filter === "ap" ? ("p30" as const) : kind;
		const accMin =
			kind === "b30" && prep.b30Filter === "99"
				? 99
				: kind === "b30" && prep.b30Filter === "98"
					? 98
					: undefined;
		const data = await b19Card(host.rt, save, host.db, userId, catalog, {
			nnum,
			mode,
			accMin,
			locale,
			showTagAnalysis: prep.tagOn,
			stddevExcludeP3: prep.sdExcludeP3,
			notes,
			peerDeadline,
			onExternalWait,
		});
		const classic = classicCardTemplate(kind);
		return {
			templateId: cardStyleTemplate(kind, style) ?? classic,
			classicTemplateId: classic,
			data: {
				...data,
				hideRecordStats: !prep.statsOn,
				cardKind: kind,
				cardStyle: style,
			},
		};
	}
	if (kind === "song" && song) {
		const built = await buildSongCard(
			host.rt,
			save,
			host.db,
			catalog,
			{
				chart: song.chart,
				level: song.level,
				locale,
				notes,
			},
			{ onExternalWait },
		);
		if ("error" in built) return { error: built.error, status: built.status };
		return {
			templateId: built.templateId,
			classicTemplateId: built.templateId,
			data: { ...built.data, theme: themeKey, locale, cardKind: kind },
		};
	}
	if (kind === "info") {
		const data = await infoCard(host.rt, save, host.db, userId, catalog, {
			locale,
			notes,
			token,
		});
		const classic = classicCardTemplate(kind);
		return {
			templateId: cardStyleTemplate(kind, style) ?? classic,
			classicTemplateId: classic,
			data: { ...data, cardKind: kind, cardStyle: style },
		};
	}
	const [snaps, history] = await Promise.all([
		loadHisb30Snaps(host.db, userId),
		loadSaveHistory(host.rt, host.db, token),
	]);
	const data = await buildUpdateCard(
		host.rt,
		save,
		catalog,
		history,
		notes,
		snaps,
		{ locale },
	);
	const cardData = {
		...data,
		theme: themeKey,
		locale,
		cardKind: kind,
		cardStyle: style,
		hisb30Snaps: snaps,
	};
	prefetchIlls(updateCardImages(host.rt, cardData));
	const classic = classicCardTemplate(kind);
	return {
		templateId: cardStyleTemplate(kind, style) ?? classic,
		classicTemplateId: classic,
		data: cardData,
	};
}
