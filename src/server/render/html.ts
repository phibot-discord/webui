import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, isAbsolute, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { artFactories } from "@/phi/art-compiled";
import { evictOldest } from "@/phi/lib/lru";
import { appRoot, assetsDir, illDir } from "@/server/paths";
import { exists } from "@/server/vfs";
import {
	type ArtFactory,
	type ArtRenderOptions,
	artImports,
	artKey,
	resolveArtPath,
} from "./art-runtime";
import { readAssetCached } from "./asset-cache";
import { isMemImageUrl, readMemImage } from "./mem-images";

const factories = artFactories as Record<string, ArtFactory>;

function renderOptions(filename: string): ArtRenderOptions {
	const options: ArtRenderOptions = {
		filename,
		resolveFilename: (src, opts) => resolveArtPath(src, opts.filename),
		include: (src, data, blocks, opts) => {
			const resolved = opts.resolveFilename(src, opts);
			const key = artKey(resolved);
			const factory = factories[key];
			if (!factory) throw new Error(`template not found: ${resolved}`);
			return factory(artImports, renderOptions(resolved))(
				data,
				blocks as object | undefined,
			);
		},
	};
	return options;
}

export function compileArt(
	file: string,
	data: Record<string, unknown>,
): string {
	const factory = factories[artKey(file)];
	if (!factory) throw new Error(`template not found: ${file}`);
	return factory(artImports, renderOptions(file))(data);
}

const TAG_RE = /<(?:img|link|source|image)\b[^>]*>/gi;
const SRC_RE = /\b(?:src|href)=["']([^"']+)["']/gi;

export type ImageAsset = { src: string; data: Buffer };

function canonicalPath(p: string): string {
	try {
		return realpathSync(/*turbopackIgnore: true*/ p);
	} catch {
		return resolve(/*turbopackIgnore: true*/ p);
	}
}

type AllowedRoots = {
	exact: Set<string>;
	prefixes: string[];
};

const rootsCache = new Map<string, AllowedRoots>();
const ROOTS_CACHE_MAX = 64;
const tempPrefixCache = new Map<string, string[]>();

function allowedAssetRoots(baseDir?: string): AllowedRoots {
	const raw = [
		assetsDir(),
		illDir(),
		process.env.PHI_ILL_CACHE?.trim() || "/tmp/phi-web-ill",
		"/tmp/phi-web-ill-blur",
		process.env.PHI_RADAR_CACHE?.trim() || join(tmpdir(), "phi-tag-radar"),
		join(appRoot(), "src/fonts"),
		baseDir ?? "",
	];
	const cacheKey = raw.join("\0");
	const cached = rootsCache.get(cacheKey);
	if (cached) return cached;
	const exact = new Set<string>();
	const prefixes: string[] = [];
	for (const r of raw) {
		if (!r) continue;
		for (const candidate of [
			resolve(/*turbopackIgnore: true*/ r),
			canonicalPath(r),
		]) {
			if (!exact.has(candidate)) {
				exact.add(candidate);
				prefixes.push(`${candidate}${sep}`);
			}
		}
	}
	const out: AllowedRoots = { exact, prefixes };
	rootsCache.set(cacheKey, out);
	evictOldest(rootsCache, ROOTS_CACHE_MAX);
	return out;
}

function phiTempPrefixes(): string[] {
	const tmp = tmpdir();
	const cached = tempPrefixCache.get(tmp);
	if (cached) return cached;
	const seen = new Set<string>();
	const prefixes: string[] = [];
	for (const base of [
		resolve(/*turbopackIgnore: true*/ tmp),
		canonicalPath(tmp),
		"/tmp",
	]) {
		const prefix = `${base}${sep}phi-`;
		if (!seen.has(prefix)) {
			seen.add(prefix);
			prefixes.push(prefix);
		}
	}
	tempPrefixCache.set(tmp, prefixes);
	return prefixes;
}

function isPhiTempPath(target: string): boolean {
	for (const prefix of phiTempPrefixes()) {
		if (target.startsWith(prefix)) {
			if (target.indexOf(sep, prefix.length) >= 0) return true;
		}
	}
	return false;
}

function isInsideRoots(target: string, roots: AllowedRoots): boolean {
	if (isPhiTempPath(target) || roots.exact.has(target)) return true;
	for (const prefix of roots.prefixes) {
		if (target.startsWith(prefix)) return true;
	}
	return false;
}

export function isAllowedLocalAssetPath(
	file: string,
	baseDir?: string,
): boolean {
	if (file.startsWith("phi-css://") || isMemImageUrl(file)) return true;
	if (!file || file.includes("\0")) return false;
	const roots = allowedAssetRoots(baseDir);
	const resolved = resolve(/*turbopackIgnore: true*/ file);
	if (!isInsideRoots(resolved, roots)) return false;
	const real = canonicalPath(file);
	return real === resolved || isInsideRoots(real, roots);
}

function localFileFromSpec(spec: string, baseDir: string): string | undefined {
	if (/^(data:|https?:|cid:|#|phi-css:|phi-mem:)/i.test(spec)) return undefined;
	let file: string;
	try {
		file = spec.startsWith("file://")
			? decodeURIComponent(spec.replace(/^file:\/\//, ""))
			: spec;
	} catch {
		return undefined;
	}
	if (!isAbsolute(file) && !file.startsWith("phi-css://"))
		file = resolve(baseDir, file);
	if (!isAllowedLocalAssetPath(file, baseDir)) return undefined;
	return file;
}

export function collectLocalAssetPaths(
	html: string,
	baseDir: string,
): string[] {
	const out: string[] = [];
	const seenSpec = new Set<string>();
	const seenFile = new Set<string>();
	for (const tag of html.matchAll(TAG_RE)) {
		for (const m of tag[0].matchAll(SRC_RE)) {
			const spec = m[1];
			if (!spec || seenSpec.has(spec)) continue;
			seenSpec.add(spec);
			const file = localFileFromSpec(spec, baseDir);
			if (!file || seenFile.has(file)) continue;
			seenFile.add(file);
			out.push(file);
		}
	}
	return out;
}

const ENTITIES: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	"#34": '"',
	"#38": "&",
	"#39": "'",
	"#60": "<",
	"#62": ">",
};

function imageFileFromSpec(spec: string, baseDir: string): string | undefined {
	const file = localFileFromSpec(spec, baseDir);
	if (!file || !spec.includes("&") || exists(file)) return file;
	const plain = localFileFromSpec(
		spec.replace(
			/&(amp|lt|gt|quot|#34|#38|#39|#60|#62);/g,
			(m, name: string) => ENTITIES[name] ?? m,
		),
		baseDir,
	);
	return plain && exists(plain) ? plain : file;
}

function readAllowedLocalImage(
	file: string,
	missing: Set<string>,
): Buffer | undefined {
	if (isMemImageUrl(file)) {
		const data = readMemImage(file);
		if (data) return data;
		missing.add(file);
		return undefined;
	}
	try {
		if (exists(file)) return readAssetCached(file);
	} catch {}
	if (isImage(file)) missing.add(file);
	return undefined;
}

export function readLocalImage(
	file: string,
	missing: Set<string>,
	baseDir?: string,
): Buffer | undefined {
	if (!isAllowedLocalAssetPath(file, baseDir)) return undefined;
	return readAllowedLocalImage(file, missing);
}

const DATA_IMAGE_RE = /^data:image\/([a-z0-9.+-]+);base64,/i;
const LARGE_DATA_URI_MIN = 512;

export function rewriteLocalUrls(
	html: string,
	baseDir: string,
): { html: string; images: ImageAsset[]; missingImages: string[] } {
	const images: ImageAsset[] = [];
	const missing = new Set<string>();
	const seen = new Set<string>();
	const resolvedSpec = new Map<string, string | null>();
	const html2 = html.replace(TAG_RE, (tag) =>
		tag.replace(SRC_RE, (m, spec: string) => {
			const memo = resolvedSpec.get(spec);
			if (memo !== undefined) {
				return memo === null ? m : m.replace(spec, memo);
			}
			if (isMemImageUrl(spec)) {
				const data = readMemImage(spec);
				if (data) {
					if (!seen.has(spec)) {
						seen.add(spec);
						images.push({ src: spec, data });
					}
					resolvedSpec.set(spec, null);
				} else {
					missing.add(spec);
					resolvedSpec.set(spec, null);
				}
				return m;
			}
			const dataMatch = DATA_IMAGE_RE.exec(spec);
			if (dataMatch) {
				const subtype = (dataMatch[1] ?? "").toLowerCase();
				const buf = Buffer.from(spec.slice(spec.indexOf(",") + 1), "base64");
				if (subtype !== "svg+xml" && spec.length > LARGE_DATA_URI_MIN) {
					const ext =
						subtype === "jpeg" ? "jpg" : subtype.replace(/[^a-z0-9]/g, "");
					const key = `phi-data://${createHash("sha1").update(buf).digest("hex").slice(0, 24)}${ext ? `.${ext}` : ""}`;
					if (!seen.has(key)) {
						seen.add(key);
						images.push({ src: key, data: buf });
					}
					resolvedSpec.set(spec, key);
					return m.replace(spec, key);
				}
				if (!seen.has(spec)) {
					seen.add(spec);
					images.push({ src: spec, data: buf });
				}
				resolvedSpec.set(spec, null);
				return m;
			}
			const file = imageFileFromSpec(spec, baseDir);
			if (!file) {
				resolvedSpec.set(spec, null);
				return m;
			}
			const url = file.startsWith("phi-css://")
				? file
				: pathToFileURL(file).href;
			if (!isImage(file)) {
				const next = exists(file) ? url : null;
				resolvedSpec.set(spec, next);
				return next ? m.replace(spec, next) : m;
			}
			if (!seen.has(url)) {
				const data = readAllowedLocalImage(file, missing);
				if (!data) {
					resolvedSpec.set(spec, null);
					return m;
				}
				seen.add(url);
				images.push({ src: url, data });
			}
			resolvedSpec.set(spec, url);
			return m.replace(spec, url);
		}),
	);
	return { html: html2, images, missingImages: [...missing] };
}

const IMAGE_EXTS = new Set([
	".png",
	".jpg",
	".jpeg",
	".webp",
	".gif",
	".svg",
	".bmp",
]);

function isImage(file: string) {
	return IMAGE_EXTS.has(extname(file).toLowerCase());
}
