import { basename } from "node:path";
import {
	type ImageSource,
	type Node,
	Renderer,
	setGlyphCacheMaxBytes,
} from "@takumi-rs/core";
import sharp from "sharp";
import { fromHtml } from "takumi-js/helpers/html";
import { evictOldest } from "@/phi/lib/lru";
import { logger } from "../logger";
import { renderLock } from "../render-lock";
import {
	type EncodedImage,
	type FontEntry,
	formatExt,
	formatMime,
	type RenderEncoding,
	type RenderedImage,
	type RenderFormat,
	type TemplateDefinition,
} from "../sdk";
import {
	collectStylesheets,
	isJapaneseDocument,
	preferJapaneseFonts,
	stripScripts,
	stripUnsupportedCss,
} from "./css";
import { PHI_FONT_FAMILIES } from "./fonts";
import { type ImageAsset, readLocalImage, rewriteLocalUrls } from "./html";
import {
	fitPaint,
	type PaintQuality,
	type PaintSize,
	PIXEL_RATIO,
} from "./paint-budget";
import { fitPaintImages } from "./paint-images";
import { PaintMemo, paintKey } from "./paint-memo";
import {
	dropRemoteImages,
	markRemoteImagesFailed,
	mayHaveEmoji,
	withRemoteImages,
} from "./remote-images";

const RENDERER_CACHE_BYTES = 160 * 1024 * 1024;
const GLYPH_CACHE_BYTES = 32 * 1024 * 1024;
setGlyphCacheMaxBytes(GLYPH_CACHE_BYTES);

const MEASURE_VIEWPORT_H = 16_000;
export const MEASURE_SLACK_PX = 24;
const NATIVE_WEBP_MAX_PIXELS = 2_000_000;
const heightCache = new Map<string, number>();
const HEIGHT_CACHE_MAX = 200;

function wrapPixelRoot(html: string, badge?: BadgeSpec) {
	const root = `<div class="phi-pixel-fill"></div><div class="phi-pixel-root">`;
	const end = `${badge ? `<div class="phi-source-badge is-${badge.side}">${badge.label}</div>` : ""}</div>`;
	const open = /<body\b[^>]*>/i.exec(html);
	if (open && open.index !== undefined) {
		const afterOpen = open.index + open[0].length;
		const closeIdx = html.lastIndexOf("</body>");
		if (closeIdx >= afterOpen) {
			return `${html.slice(0, afterOpen)}${root}${html.slice(afterOpen, closeIdx)}${end}${html.slice(closeIdx)}`;
		}
		const closeRe = /<\/body>/i.exec(html.slice(afterOpen));
		if (closeRe && closeRe.index !== undefined) {
			const at = afterOpen + closeRe.index;
			return `${html.slice(0, afterOpen)}${root}${html.slice(afterOpen, at)}${end}${html.slice(at)}`;
		}
		return `${html.slice(0, afterOpen)}${root}${html.slice(afterOpen)}${end}`;
	}
	return `${root}${html}${end}`;
}

export type BadgeSide = "left" | "right";
export type BadgeSpec = { side: BadgeSide; label: string };

function normalizeBadge(badge?: BadgeSide | BadgeSpec): BadgeSpec | undefined {
	if (!badge) return undefined;
	if (typeof badge === "string") return { side: badge, label: "PhiBot Save" };
	return badge.label ? badge : undefined;
}

const SOURCE_BADGE_CSS = `.phi-source-badge { position: absolute; top: 12px; z-index: 50; display: flex; align-items: center; justify-content: center; height: 24px; margin: 0; padding: 2px 11px 0; border: 1px solid rgba(255, 255, 255, 0.4); border-radius: 12px; background-color: rgba(8, 12, 22, 0.72); color: #ffffff; font-family: Aldrich, NotoSansSC, sans-serif; font-size: 13px; line-height: 1; letter-spacing: 0.04em; white-space: nowrap; } .phi-source-badge.is-right { right: 12px; } .phi-source-badge.is-left { left: 12px; }`;

function rootBoxCss(cssWidth: number) {
	return `html, body { position: relative !important; width: ${cssWidth}px !important; height: auto !important; min-height: min-content !important; overflow: visible !important; transform: none !important; }`;
}

function measureRootCss(cssWidth: number) {
	return `.phi-pixel-fill { display: none !important; }
.phi-pixel-root { position: relative !important; z-index: 0 !important; width: ${cssWidth}px !important; overflow: visible !important; }`;
}

function paintRootCss(cssWidth: number, paint: PaintSize) {
	const fill = Math.ceil(paint.width / paint.ratio);
	const cover = Math.ceil(paint.height / paint.ratio);
	return `.phi-pixel-fill { display: block !important; position: absolute !important; left: 0 !important; top: 0 !important; width: ${fill}px !important; height: ${cover}px !important; margin: 0 !important; background: inherit !important; }
.phi-pixel-root { position: relative !important; z-index: 0 !important; width: ${cssWidth}px !important; min-height: ${cover}px !important; overflow: visible !important; }`;
}

function rememberHeight(key: string, height: number) {
	heightCache.delete(key);
	heightCache.set(key, height);
	evictOldest(heightCache, HEIGHT_CACHE_MAX);
}

const cssTransformCache = new Map<string, string>();
const CSS_CACHE_MAX = 256;

function transformSheet(sheet: string): string {
	const hit = cssTransformCache.get(sheet);
	if (hit !== undefined) {
		cssTransformCache.delete(sheet);
		cssTransformCache.set(sheet, hit);
		return hit;
	}
	const out = stripUnsupportedCss(sheet);
	cssTransformCache.set(sheet, out);
	evictOldest(cssTransformCache, CSS_CACHE_MAX);
	return out;
}

function fmtMs(ms: number) {
	if (ms < 1000) return `${Math.round(ms)}ms`;
	return `${(ms / 1000).toFixed(2)}s`;
}

function withHtmlMs(img: RenderedImage, htmlMs: number): RenderedImage {
	return { ...img, timings: { ...img.timings, htmlMs } };
}

type CssImageRef = { src: string; file: string };
const cssImageRefCache = new Map<string, CssImageRef[]>();
const CSS_IMAGE_REF_CACHE_MAX = 256;

function extractCssImageRefs(css: string): CssImageRef[] {
	if (!css.includes("url(") && !css.includes("URL(")) return [];
	const hit = cssImageRefCache.get(css);
	if (hit) {
		cssImageRefCache.delete(css);
		cssImageRefCache.set(css, hit);
		return hit;
	}
	const refs: CssImageRef[] = [];
	const re = /url\("?(file:[^")]+|phi-css:[^")]+)"?\)/gi;
	const seen = new Set<string>();
	let m = re.exec(css);
	while (m) {
		const src = m[1];
		if (!src || seen.has(src)) {
			m = re.exec(css);
			continue;
		}
		seen.add(src);
		let file = src;
		if (src.startsWith("file:")) {
			try {
				file = decodeURIComponent(src.replace(/^file:\/\//, ""));
			} catch {
				m = re.exec(css);
				continue;
			}
		}
		refs.push({ src, file });
		m = re.exec(css);
	}
	cssImageRefCache.set(css, refs);
	evictOldest(cssImageRefCache, CSS_IMAGE_REF_CACHE_MAX);
	return refs;
}

function collectCssImages(
	css: string,
	missing: Set<string>,
	baseDir?: string,
): ImageAsset[] {
	const refs = extractCssImageRefs(css);
	if (!refs.length) return [];
	const out: ImageAsset[] = [];
	for (const { src, file } of refs) {
		const data = readLocalImage(file, missing, baseDir);
		if (data) out.push({ src, data });
	}
	return out;
}

function contentExtent(n: {
	height: number;
	transform?: number[];
	children?: unknown[];
}): number {
	const ty = n.transform?.[5] ?? 0;
	let max = ty + (n.height || 0);
	for (const c of (n.children || []) as (typeof n)[])
		max = Math.max(max, contentExtent(c));
	return max;
}

export type RenderHtmlOptions = {
	width?: number;
	height?: number;
	format?: RenderFormat;
	quality?: number;
	effort?: number;
	alternates?: RenderEncoding[];
	baseDir?: string;
	id?: string;
	heightKey?: string;
	paintQuality?: PaintQuality;
	maxRatio?: number;
	signal?: AbortSignal;
	badge?: BadgeSide | BadgeSpec;
};

export class RenderEngine {
	private renderer: Renderer | undefined;
	private fonts: FontEntry[] = [];
	private fontQueue: FontEntry[] = [];
	private fontsReady: Promise<Renderer> | undefined;
	private painted = new PaintMemo();

	async init() {
		this.renderer = new Renderer({ cacheMaxBytes: RENDERER_CACHE_BYTES });
		logger.ok("takumi renderer");
	}

	registerFont(entry: FontEntry) {
		this.painted.clear();
		this.fonts.push(entry);
		this.fontQueue.push(entry);
	}

	private async getRenderer(): Promise<Renderer> {
		if (!this.renderer) await this.init();
		if (!this.renderer) throw new Error("takumi renderer not initialized");
		return this.renderer;
	}

	warmFonts(): Promise<Renderer> {
		if (this.fontsReady && !this.fontQueue.length) return this.fontsReady;
		const batch = this.fontQueue.splice(0);
		const before = this.fontsReady ?? this.getRenderer();
		const ready = before.then(async (renderer) => {
			const started = performance.now();
			const results = await Promise.allSettled(
				batch.map((f) =>
					renderer.registerFont({
						name: f.name,
						data: f.data,
						weight: f.weight ?? 400,
						style: f.style ?? "normal",
						generic: f.generic,
					}),
				),
			);
			results.forEach((r, i) => {
				if (r.status === "rejected") {
					logger.error(
						`font ${batch[i]?.name} not registered: ${r.reason instanceof Error ? r.reason.message : r.reason}`,
					);
				}
			});
			if (batch.length) {
				logger.ok(
					`fonts registered (${batch.length}) in ${fmtMs(performance.now() - started)}`,
				);
			}
			return renderer;
		});
		this.fontsReady = ready;
		ready.catch(() => {
			this.fontQueue.unshift(...batch);
			if (this.fontsReady === ready) this.fontsReady = undefined;
		});
		return ready;
	}

	async renderHtml(
		rawHtml: string,
		opts: RenderHtmlOptions = {},
	): Promise<RenderedImage> {
		const started = performance.now();
		const signal = opts.signal;
		signal?.throwIfAborted();
		const fontsReady = this.warmFonts();
		const width = opts.width ?? 1200;
		const format = opts.format ?? "png";
		const quality = opts.quality ?? 90;
		const maxRatio = opts.maxRatio ?? PIXEL_RATIO;
		const baseDir = opts.baseDir ?? process.cwd();
		const id = opts.id || "html";

		let html = stripScripts(rawHtml);
		const sheets = collectStylesheets(html, baseDir);
		html = sheets.html;
		const rewritten = rewriteLocalUrls(html, baseDir);
		html = rewritten.html;
		const inline: string[] = [];
		if (html.includes("<style") || html.includes("<STYLE")) {
			html = html.replace(
				/<style\b[^>]*>([\s\S]*?)<\/style>/gi,
				(_m, css: string) => {
					inline.push(css);
					return "";
				},
			);
		}

		const ja = isJapaneseDocument(rawHtml);
		const prepared = ja ? preferJapaneseFonts(html) : html;
		const badge = normalizeBadge(opts.badge);
		const sharedSheets = [
			...sheets.sheets,
			`.help_box, .line { overflow: visible !important; max-height: none !important; }`,
			...inline,
			...(badge ? [SOURCE_BADGE_CSS] : []),
		].map((sheet) => transformSheet(ja ? preferJapaneseFonts(sheet) : sheet));
		const tAssets = performance.now();
		const missing = new Set(rewritten.missingImages);
		const cssImages = sharedSheets.flatMap((s) =>
			collectCssImages(s, missing, baseDir),
		);
		const missingImages = [...missing];
		if (missingImages.length) {
			const names = missingImages.slice(0, 5).map((f) => basename(f));
			logger.warn(
				`card ${id}: ${missingImages.length} image(s) missing: ${names.join(", ")}`,
			);
		}
		const wrappedHtml = wrapPixelRoot(prepared, badge);
		const hasEmoji = mayHaveEmoji(prepared);
		const [local, remote] = await Promise.all([
			fitPaintImages(
				[...rewritten.images, ...cssImages].map((i) => ({
					src: i.src,
					data: i.data,
					cache: "auto" as const,
				})),
			),
			hasEmoji
				? withRemoteImages(fromHtml(wrappedHtml).node, {
						emoji: true,
						signal,
					})
				: Promise.resolve<{ source: string | Node; images: ImageSource[] }>({
						source: wrappedHtml,
						images: [],
					}),
		]);
		const renderSource: Node | string =
			"node" in remote ? remote.node : remote.source;
		const assetsMs = performance.now() - tAssets;

		const paintQuality = opts.paintQuality ?? "fast";
		let height = opts.height;
		const heightKey = opts.heightKey
			? `${opts.heightKey}|w${width}`
			: undefined;
		let heightCached: "hit" | "miss" | undefined;
		if (height && height > 64 && heightKey) {
			heightCached = "hit";
			rememberHeight(heightKey, height);
			logger.info(`height cache hit ${heightKey} → ${height}`);
		} else if (!height && heightKey) {
			const cached = heightCache.get(heightKey);
			if (cached && cached > 64) {
				height = cached;
				heightCached = "hit";
				logger.info(`height cache hit ${heightKey} → ${cached}`);
			}
		}

		const memoKey = missingImages.length
			? undefined
			: paintKey({
					html: wrappedHtml,
					images: [...local, ...remote.images],
					settings: [
						sharedSheets,
						width,
						format,
						quality,
						opts.effort,
						opts.alternates,
						paintQuality,
						maxRatio,
					],
				});
		const same = memoKey && this.painted.get(memoKey, height);
		if (same) {
			const paintMs = performance.now() - started;
			logger.info(`card ${id} unchanged, reused in ${fmtMs(paintMs)}`);
			return {
				...same,
				timings: {
					assetsMs,
					rasterMs: 0,
					encodeMs: 0,
					paintMs,
					heightCache: heightCached,
				},
			};
		}

		const renderer = await fontsReady;
		const fontFamilies = ja
			? ["NotoSansJP", ...PHI_FONT_FAMILIES.filter((f) => f !== "NotoSansJP")]
			: [...PHI_FONT_FAMILIES];
		const lang = ja ? "ja" : "zh-CN";
		const hasAlternates = Boolean(opts.alternates?.length);
		const paintLocked = (source: Node | string, images: ImageSource[]) =>
			renderLock.run(async () => {
				const measureHeight = async (ratio: number) => {
					signal?.throwIfAborted();
					const measured = await renderer.measure(source, {
						width: Math.round(width * ratio),
						height: Math.round(MEASURE_VIEWPORT_H * ratio),
						devicePixelRatio: ratio,
						css: [...sharedSheets, rootBoxCss(width), measureRootCss(width)],
						images,
						fontFamilies,
						lang,
						signal,
					});
					const boxW = (measured.width || 0) / ratio;
					const boxH = (measured.height || 0) / ratio;
					const extent = Math.max(
						1,
						Math.ceil(contentExtent(measured) / ratio),
					);
					let raw = Math.max(boxH, extent);
					if (
						extent >= MEASURE_VIEWPORT_H - 1 &&
						boxH > 64 &&
						boxH + MEASURE_SLACK_PX < extent
					) {
						raw = boxH;
					}
					const using = Math.min(
						MEASURE_VIEWPORT_H,
						Math.max(1, Math.ceil(raw) + MEASURE_SLACK_PX),
					);
					logger.info(
						`measured @${ratio}x box ${boxW}x${boxH} content ${extent} using ${using}`,
					);
					return using;
				};
				let measureMs: number | undefined;
				if (!height) {
					const tMeasure = performance.now();
					height = await measureHeight(PIXEL_RATIO);
					const { ratio } = fitPaint(
						width,
						height,
						PIXEL_RATIO,
						paintQuality,
						maxRatio,
					);
					if (ratio !== PIXEL_RATIO) height = await measureHeight(ratio);
					measureMs = performance.now() - tMeasure;
					if (heightKey) heightCached = "miss";
					if (heightKey && height > 64 && !missingImages.length)
						rememberHeight(heightKey, height);
				}

				const paint = fitPaint(
					width,
					height,
					PIXEL_RATIO,
					paintQuality,
					maxRatio,
				);
				if (paint.ratio < PIXEL_RATIO) {
					logger.warn(
						`paint ${id} ${width}x${height} ratio ${paint.ratio.toFixed(3)} (Takumi ${paint.width}x${paint.height})`,
					);
				}
				const useNative =
					!hasAlternates &&
					(format === "png" ||
						(format === "webp" &&
							paint.width * paint.height < NATIVE_WEBP_MAX_PIXELS));
				signal?.throwIfAborted();
				const t0 = performance.now();
				const buf = await renderer.render(source, {
					width: paint.width,
					height: paint.height,
					devicePixelRatio: paint.ratio,
					format: useNative ? format : "raw",
					quality: useNative && format === "webp" ? quality : undefined,
					css: [...sharedSheets, rootBoxCss(width), paintRootCss(width, paint)],
					images,
					fontFamilies,
					lang,
					signal,
				});
				const rasterMs = performance.now() - t0;
				return {
					buf,
					paint,
					height,
					ratio: paint.ratio,
					rasterMs,
					measureMs,
					useNative,
				};
			}, signal);

		let painted: Awaited<ReturnType<typeof paintLocked>>;
		try {
			painted = await paintLocked(renderSource, [...local, ...remote.images]);
		} catch (err) {
			if (signal?.aborted || !remote.images.length || !("node" in remote))
				throw err;
			const broken = await renderLock.run(
				() => undecodableImages(renderer, remote.images, signal),
				signal,
			);
			if (!broken.length) throw err;
			logger.warn(
				`card ${id}: dropped undecodable remote images ${broken.join(", ")}`,
			);
			markRemoteImagesFailed(broken);
			const gone = new Set(broken);
			painted = await paintLocked(dropRemoteImages(remote.node, gone), [
				...local,
				...remote.images.filter((i) => !gone.has(i.src)),
			]);
		}
		signal?.throwIfAborted();
		const { ratio, measureMs, rasterMs, useNative } = painted;
		height = painted.height;
		const encoded = useNative
			? {
					main: {
						bytes: Buffer.from(painted.buf),
						mime: formatMime(format),
						ext: formatExt(format),
					},
					alternates: [] as EncodedImage[],
					encodeMs: 0,
				}
			: await encodeRaw(
					painted.buf,
					{ width: painted.paint.width, height: painted.paint.height },
					{ format, quality, effort: opts.effort },
					opts.alternates ?? [],
				);

		const ms = performance.now() - started;
		const ratioLabel = Number.isInteger(ratio)
			? String(ratio)
			: ratio.toFixed(3);
		const { main, alternates } = encoded;
		const sizes = [main, ...alternates]
			.map((img) => `${img.ext} ${img.bytes.length}B`)
			.join(" + ");
		const exts = [main, ...alternates].map((img) => img.ext).join("+");
		logger.ok(
			`card ${id} ${width}x${height} @${ratioLabel}x ${paintQuality} ${sizes} in ${Math.round(ms)}ms (raster ${fmtMs(rasterMs)} ${exts} ${fmtMs(encoded.encodeMs)})`,
		);
		const img: RenderedImage = {
			bytes: main.bytes,
			mime: main.mime,
			ext: main.ext,
			...(alternates.length ? { alternates } : {}),
			width,
			height,
			timings: {
				assetsMs,
				measureMs,
				rasterMs,
				encodeMs: encoded.encodeMs,
				paintMs: ms,
				heightCache: heightCached,
			},
			...(missingImages.length ? { missingImages } : {}),
		};
		if (memoKey) this.painted.set(memoKey, img, measureMs !== undefined);
		return img;
	}

	async renderTemplate(
		def: TemplateDefinition,
		data: Record<string, unknown>,
		helpers: {
			compileArt: (page: string, data: Record<string, unknown>) => string;
			resources: string;
		},
		opts: {
			heightKey?: string;
			height?: number;
			paintQuality?: PaintQuality;
			encoding?: RenderEncoding;
			alternates?: RenderEncoding[];
			signal?: AbortSignal;
			badge?: boolean | string;
		} = {},
	): Promise<RenderedImage> {
		const started = performance.now();
		opts.signal?.throwIfAborted();
		const tHtml = performance.now();
		const html = await def.html(data, helpers);
		const htmlMs = performance.now() - tHtml;
		const badgeLabel =
			typeof opts.badge === "string"
				? opts.badge.trim()
				: opts.badge
					? "PhiBot Save"
					: "";
		const img = await this.renderHtml(html, {
			width: def.width,
			height: opts.height ?? def.height,
			format: opts.encoding?.format ?? def.format,
			quality: opts.encoding ? opts.encoding.quality : def.quality,
			effort: opts.encoding?.effort,
			alternates: opts.alternates,
			baseDir: helpers.resources,
			id: def.id,
			heightKey: opts.heightKey,
			paintQuality: opts.paintQuality,
			maxRatio: def.maxRatio,
			signal: opts.signal,
			badge: badgeLabel
				? { side: def.badgeSide ?? "right", label: badgeLabel }
				: undefined,
		});
		logger.info(
			`renderTemplate ${def.id} total ${fmtMs(performance.now() - started)}`,
		);
		return withHtmlMs(img, htmlMs);
	}

	async close() {
		this.renderer = undefined;
		this.fontsReady = undefined;
		this.fontQueue = [...this.fonts];
	}
}

async function undecodableImages(
	renderer: Renderer,
	images: ImageSource[],
	signal?: AbortSignal,
): Promise<string[]> {
	const out: string[] = [];
	for (const image of images) {
		signal?.throwIfAborted();
		try {
			await renderer.render(
				{ type: "image", src: image.src, width: 1, height: 1 },
				{
					width: 1,
					height: 1,
					format: "raw",
					images: [{ ...image, cache: "none" }],
					signal,
				},
			);
		} catch {
			out.push(image.src);
		}
	}
	return out;
}

type PixmapSize = { width: number; height: number };

const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const ALPHA_MASK = LITTLE_ENDIAN ? 0xff000000 | 0 : 0x000000ff;

export function isOpaqueRgba(raw: Buffer): boolean {
	const len = raw.byteLength;
	if ((len & 3) !== 0) return false;
	if ((raw.byteOffset & 3) === 0) {
		const u32 = new Uint32Array(raw.buffer, raw.byteOffset, len >>> 2);
		const n = u32.length;
		let i = 0;
		while (i + 4096 <= n) {
			let acc = -1;
			const end = i + 4096;
			for (; i < end; i += 8) {
				acc &=
					u32[i]! &
					u32[i + 1]! &
					u32[i + 2]! &
					u32[i + 3]! &
					u32[i + 4]! &
					u32[i + 5]! &
					u32[i + 6]! &
					u32[i + 7]!;
			}
			if ((acc & ALPHA_MASK) !== ALPHA_MASK) return false;
		}
		const n8 = n & ~7;
		for (; i < n8; i += 8) {
			const combined =
				u32[i]! &
				u32[i + 1]! &
				u32[i + 2]! &
				u32[i + 3]! &
				u32[i + 4]! &
				u32[i + 5]! &
				u32[i + 6]! &
				u32[i + 7]!;
			if ((combined & ALPHA_MASK) !== ALPHA_MASK) return false;
		}
		for (; i < n; i++) {
			if ((u32[i]! & ALPHA_MASK) !== ALPHA_MASK) return false;
		}
		return true;
	}
	for (let i = 3; i < len; i += 4) {
		if (raw[i] !== 255) return false;
	}
	return true;
}

async function encodeRaw(
	raw: Buffer,
	size: PixmapSize,
	main: RenderEncoding,
	alternates: RenderEncoding[],
): Promise<{
	main: EncodedImage;
	alternates: EncodedImage[];
	encodeMs: number;
}> {
	const expected = size.width * size.height * 4;
	if (raw.byteLength !== expected) {
		throw new Error(
			`raw pixmap ${raw.byteLength}B != ${size.width}x${size.height}x4 (${expected}B)`,
		);
	}
	const t1 = performance.now();
	const needsAlphaCheck =
		main.format !== "jpeg" || alternates.some((e) => e.format !== "jpeg");
	const opaque = needsAlphaCheck ? isOpaqueRgba(raw) : false;
	const [first, rest] = await Promise.all([
		encodeOne(raw, size, main, opaque),
		Promise.all(alternates.map((e) => encodeOne(raw, size, e, opaque))),
	]);
	return {
		main: first,
		alternates: rest,
		encodeMs: performance.now() - t1,
	};
}

async function encodeOne(
	raw: Buffer,
	size: PixmapSize,
	encoding: RenderEncoding,
	opaque: boolean,
): Promise<EncodedImage> {
	let pipeline = sharp(raw, {
		raw: { width: size.width, height: size.height, channels: 4 },
	});
	const quality = encoding.quality ?? 90;
	let bytes: Buffer;
	if (encoding.format === "jpeg") {
		bytes = await pipeline.jpeg({ quality }).toBuffer();
	} else if (encoding.format === "webp") {
		if (opaque) pipeline = pipeline.removeAlpha();
		const effort = encoding.effort ?? 0;
		const webpQuality =
			effort === 0 && quality < 100 ? Math.min(100, quality + 1) : quality;
		bytes = await pipeline.webp({ quality: webpQuality, effort }).toBuffer();
	} else {
		if (opaque) pipeline = pipeline.removeAlpha();
		bytes = await pipeline.png({ compressionLevel: 1 }).toBuffer();
	}
	return {
		bytes,
		mime: formatMime(encoding.format),
		ext: formatExt(encoding.format),
	};
}
