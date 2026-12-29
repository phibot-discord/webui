import type { CardStats } from "@/lib/card-stats";
import type { PhiraSnapshot } from "@/lib/phira-account";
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
import { cardBackgroundKey } from "@/phi/lib/catalog";
import type { CardPhase } from "@/phi/lib/external";
import { fCompute } from "@/phi/lib/fcompute";
import { TtlLru } from "@/phi/lib/lru";
import { getNotes } from "@/phi/lib/notes";
import {
	buildPhiraB19Card,
	buildPhiraInfoCard,
	buildPhiraSongCard,
	buildPhiraUpdateCard,
} from "@/phi/lib/phira-cards";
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
} from "./card-kinds";
import { dataTimeoutMs, heightInputs, paintTimeoutMs } from "./card-paint-plan";
import { cardLink, readCardObject } from "./card-store";
import { getDataHost } from "./data-host";
import { getHost, type WebHost } from "./host";
import { etagMatches } from "./http";
import { logger, withDiscordUid } from "./logger";
import {
	getPhiraCardEpoch,
	loadPhiraBound,
	type PhiraBoundErr,
	type PhiraHistory,
	resolvePhiraCardEpoch,
} from "./phira-bound";
import { r2ErrorSince, withR2ErrorScope } from "./r2";
import { cardLinksReady } from "./r2-base";
import { SharedInflight, withTimeout } from "./render-lock";
import { formatExt, formatMime } from "./sdk";

const DISPLAY_MIME = formatMime(CARD_DISPLAY.format);
const CARD_FILE_EXT = formatExt(CARD_DISPLAY.format);

export type PhiraRenderOk = {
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

type PaintHooks = {
	onPaint?: (info: { uiLocale?: PhiLocale }) => void;
	onPhase?: (phase: CardPhase) => void;
};

type PaintEvents = {
	onPaint?: () => void;
	onPhase?: (phase: CardPhase) => void;
};

export type PhiraCardRenderOpts = {
	count?: number;
	locale?: PhiLocale;
	fallbackLocale?: PhiLocale;
	ifNoneMatch?: string | null;
	showRecordStats?: boolean;
	download?: boolean;
	direct?: boolean;
	linkCacheControl?: string;
	epoch?: string;
	style?: string;
	b30Filter?: B30Filter;
	chart?: string;
	fresh?: boolean;
	signal?: AbortSignal;
} & PaintHooks;

type PhiraCardPrep = {
	started: number;
	data: Awaited<ReturnType<typeof getDataHost>>;
	userId: string;
	kind: CardKind;
	snapshot: PhiraSnapshot;
	history: PhiraHistory;
	locale: PhiLocale;
	nnum: number;
	statsOn: boolean;
	style: CardStyle;
	b30Filter: B30Filter;
	chartId?: number;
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

async function preparePhiraCardCache(
	userId: string,
	kind: CardKind,
	opts: PhiraCardRenderOpts = {},
): Promise<PhiraCardPrep | PhiraBoundErr> {
	const started = performance.now();
	const data = await getDataHost();
	const [bound, notes, epoch] = await Promise.all([
		loadPhiraBound(userId),
		getNotes(data.db, userId),
		getPhiraCardEpoch(data.store, userId),
	]);
	if ("error" in bound) return bound;

	const { snapshot, history } = bound;
	const locale = resolvePhiLocale(
		opts.locale,
		notes.locale,
		opts.fallbackLocale,
	);
	const nnum = clampCount(opts.count != null ? String(opts.count) : "33");
	notes.cardBackground = cardBackgroundKey(notes.cardBackground);
	const statsOn = opts.showRecordStats ?? notes.showRecordStats !== false;
	const style = parseCardStyle(
		kind,
		opts.style ?? (isStyledKind(kind) ? notes.cardStyle?.[kind] : undefined),
	);
	const b30Filter: B30Filter =
		kind === "b30" ? parseB30Filter(opts.b30Filter) : "all";

	let chartId: number | undefined;
	if (kind === "song") {
		const raw = Number(String(opts.chart ?? "").trim());
		if (Number.isInteger(raw) && raw > 0 && raw <= 2_147_483_647) {
			chartId = raw;
		} else {
			chartId =
				snapshot.pool.best[0]?.chart ??
				snapshot.pool.recent[0]?.chart ??
				(Number(Object.keys(snapshot.charts)[0] || 0) || undefined);
		}
		if (!chartId) return { error: "unknown_card", status: 404 };
	}

	const cacheKind = `phira-${cardCacheKind(kind)}`;
	const extra =
		kind === "song" && chartId != null
			? `phira-song:${chartId}:${fCompute.formatDate(new Date(), "YYYY-MM-DD")}`
			: b30Filter !== "all"
				? `filter:${b30Filter}`
				: undefined;
	const cacheInput = cardCacheInput({
		kind: cacheKind,
		userId,
		saveRevision: `phira:${snapshot.user.id}:${snapshot.rev}:${history.snaps.length}:${history.updates.length}`,
		locale,
		epoch: resolvePhiraCardEpoch(opts.epoch, epoch, userId),
		count: nnum,
		notes,
		tagOn: false,
		statsOn,
		sdExcludeP3: false,
		style,
		extra,
		source: "phira",
		includeAvg: false,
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
		snapshot,
		history,
		locale,
		nnum,
		statsOn,
		style,
		b30Filter,
		chartId,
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
	prep: PhiraCardPrep,
): { link: string; downloadLink?: string } | undefined {
	const r2Key = cardR2Keys(prep.slot).key;
	const link = cardLink(r2Key, { cacheControl: prep.linkCacheControl });
	if (!link) return undefined;
	const downloadLink = cardLink(r2Key, {
		cacheControl: prep.linkCacheControl,
		filename: cardDownloadFilename(`phira-${prep.kind}`, CARD_FILE_EXT),
	});
	return { link, downloadLink };
}

function linkResult(
	prep: PhiraCardPrep,
	store: "mem" | "r2",
	cacheMs: number,
): PhiraRenderOk | undefined {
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

function hitResult(
	prep: PhiraCardPrep,
	hit: CachedCard,
	cacheMs: number,
): PhiraRenderOk {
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

const inflight = new SharedInflight<PhiraRenderOk | PhiraBoundErr>();
const HELD_MS = 60_000;
const HELD_MAX_BYTES = 4 * 1024 * 1024;
const heldCards = new TtlLru<PhiraRenderOk>(16);

export async function renderPhiraCard(
	userId: string,
	kind: CardKind,
	opts: PhiraCardRenderOpts = {},
): Promise<PhiraRenderOk | PhiraBoundErr> {
	return withDiscordUid(userId, () => renderPhiraCardFor(userId, kind, opts));
}

async function renderPhiraCardFor(
	userId: string,
	kind: CardKind,
	opts: PhiraCardRenderOpts = {},
): Promise<PhiraRenderOk | PhiraBoundErr> {
	const prep = await preparePhiraCardCache(userId, kind, opts);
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
	const out = await sharedPhiraCard(prep, {
		onPaint: opts.onPaint && (() => opts.onPaint?.({ uiLocale })),
		onPhase: opts.onPhase,
	});
	if ("error" in out) return out;
	return { ...out, uiLocale };
}

async function sharedPhiraCard(
	prep: PhiraCardPrep,
	hooks: PaintEvents = {},
): Promise<PhiraRenderOk | PhiraBoundErr> {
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
		return {
			...held,
			stats: {
				...held.stats,
				cache: "hit",
				store: "mem",
				prepMs: prep.prepMs,
				cacheMs: Math.round(performance.now() - tMem),
				totalMs: Math.round(performance.now() - prep.started),
			},
		};
	}
	const tWait = performance.now();
	const { value: out, joined } = await inflight.run(
		prep.key,
		prep.signal,
		(sharedSignal) => lookupOrPaint({ ...prep, signal: sharedSignal }, hooks),
	);
	if (!joined || "error" in out) return out;
	const stats: CardStats = {
		cache: out.stats.cache,
		store: out.stats.store,
		shared: true,
		prepMs: prep.prepMs,
		cacheMs: Math.round(performance.now() - tWait),
		totalMs: Math.round(performance.now() - prep.started),
	};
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

async function lookupOrPaint(
	prep: PhiraCardPrep,
	hooks: PaintEvents,
): Promise<PhiraRenderOk | PhiraBoundErr> {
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
			logger.info(`phira card cache hit ${prep.kind} ${RENDER_VERSION} r2`);
			const linked = linkResult(prep, "r2", cacheMs);
			if (linked) return linked;
		}
	} else {
		try {
			const hit = await readCachedPng(prep.key, { slot: prep.slot });
			if (hit) {
				logger.info(
					`phira card cache hit ${prep.kind} ${RENDER_VERSION} ${hit.store}`,
				);
				return hitResult(prep, hit, Math.round(performance.now() - tCache));
			}
		} catch (err) {
			logger.warn(
				`phira card cache lookup failed, rendering: ${err instanceof Error ? err.message : err}`,
			);
		}
	}
	logger.info(`phira card cache miss ${prep.kind} ${RENDER_VERSION}`);
	const cachedHeight = settleable(
		readCachedHeight(prep.data.store, prep.heightId),
	);
	await warmHost;
	return withR2ErrorScope(() =>
		paintFreshPhiraCard(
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
	prep: PhiraCardPrep,
) {
	const timeout = AbortSignal.timeout(ms);
	return {
		encoding: CARD_DISPLAY,
		...inputs,
		signal: prep.signal ? AbortSignal.any([prep.signal, timeout]) : timeout,
		badge: "Phira",
	};
}

async function paintFreshPhiraCard(
	prep: PhiraCardPrep,
	cacheMs: number,
	cachedHeight: Settleable<number | undefined>,
	hooks: PaintEvents = {},
): Promise<PhiraRenderOk | PhiraBoundErr> {
	hooks.onPaint?.();
	try {
		const elapsed = () => performance.now() - prep.started;
		const host = await getHost();
		const tData = performance.now();
		const built = await withTimeout(
			buildPhiraCardData(host, prep),
			dataTimeoutMs(elapsed()),
			`phira-${prep.kind}-data`,
		);
		const dataMs = Math.round(performance.now() - tData);
		if ("error" in built) return built;
		hooks.onPhase?.("render");
		const partial = built.data.renderPartial === true;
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
				`phira render ${built.templateId} failed, using classic: ${err instanceof Error ? err.message : err}`,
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
			fellBack || partial || r2ErrorSince(prep.started) || holed;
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
				cardDownloadFilename(`phira-${prep.kind}`, CARD_FILE_EXT),
			);
		}
		const t = img.timings;
		const result: PhiraRenderOk = {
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
			`phira render ${prep.kind}: ${err instanceof Error ? err.message : err}`,
		);
		return { error: "render_failed", status: 504 };
	}
}

async function buildPhiraCardData(
	host: WebHost,
	prep: PhiraCardPrep,
): Promise<
	| {
			templateId: string;
			classicTemplateId: string;
			data: Record<string, unknown>;
	  }
	| PhiraBoundErr
> {
	const { kind, snapshot, history, nnum, locale, notes, style, chartId } = prep;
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
		const data = await buildPhiraB19Card(host.rt, snapshot, catalog, {
			nnum,
			mode,
			accMin,
			locale,
			notes,
			showRecordStats: prep.statsOn,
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

	if (kind === "song" && chartId != null) {
		const built = await buildPhiraSongCard(host.rt, snapshot, catalog, {
			chartId,
			locale,
			notes,
		});
		if ("error" in built) return built;
		return {
			templateId: built.templateId,
			classicTemplateId: built.templateId,
			data: { ...built.data, theme: themeKey, locale, cardKind: kind },
		};
	}

	if (kind === "info") {
		const data = await buildPhiraInfoCard(host.rt, snapshot, history, catalog, {
			locale,
			notes,
		});
		const classic = classicCardTemplate(kind);
		return {
			templateId: cardStyleTemplate(kind, style) ?? classic,
			classicTemplateId: classic,
			data: { ...data, cardKind: kind, cardStyle: style },
		};
	}

	const data = await buildPhiraUpdateCard(host.rt, snapshot, history, catalog, {
		locale,
		notes,
	});
	const classic = classicCardTemplate(kind);
	return {
		templateId: cardStyleTemplate(kind, style) ?? classic,
		classicTemplateId: classic,
		data: {
			...data,
			theme: themeKey,
			locale,
			cardKind: kind,
			cardStyle: style,
		},
	};
}
