import { bareId, type PackLevelName, packLevelName } from "./chart-catalog";

export const FOOLS_PREFIX = "4-1";
export const REMOVED_PREFIX = "removed";
export const HISTORY_PREFIX = "history";
export const SIDE_TREES = [
	{ tab: "fools", prefix: FOOLS_PREFIX, perApk: false },
	{ tab: "removed", prefix: REMOVED_PREFIX, perApk: false },
	{ tab: "history", prefix: HISTORY_PREFIX, perApk: true },
] as const;
export type SideTab = (typeof SIDE_TREES)[number]["tab"];
export const JACKET_TREES = ["fools", "removed"] as const satisfies SideTab[];
export type JacketTree = (typeof JACKET_TREES)[number];

export function sidePrefix(tab: SideTab): string {
	return SIDE_TREES.find((tree) => tree.tab === tab)?.prefix ?? tab;
}
export const SIDE_ILL_DIR = "original_ill";

export const PUBLIC_ASSET_PREFIXES = [
	"original_ill/",
	"html/avatar/",
	"html/otherimg/",
	"info/",
	"phira/",
	"chart/",
	"music/",
	"pv/",
	"collection/",
	"collection-art/",
	"c9s6/",
	...SIDE_TREES.map((tree) => `${tree.prefix}/`),
];

export const LINKED_PREFIXES = ["texts/", "deduction/"];

const IN_PLACE_PREFIXES = ["tips/", "_sync/", "collection/", "web-cards/"];

export function changesInPlace(key: string): boolean {
	const k = key.replace(/^\//, "");
	if (/(^|\/)(index|specials|levels)\.json$/.test(k)) return true;
	if (k.startsWith("info/")) return !k.startsWith("info/oldInfo/");
	if (/^texts\/[^/]+\.json$/.test(k)) return true;
	return IN_PLACE_PREFIXES.some((prefix) => k.startsWith(prefix));
}

const KINDS = {
	jacket: "original_ill/ill/",
	low: "original_ill/illLow/",
	blur: "original_ill/illBlur/",
	chart: "phira/",
	json: "chart/",
	music: "music/",
	video: "pv/",
	avatar: "html/avatar/",
	info: "info/",
	collection: "collection/",
	art: "collection-art/",
	hidden: "c9s6/",
} as const;

export type AssetKind = keyof typeof KINDS | "other";
export type AssetFile = { key: string; size: number; v?: string };

const TEXT_EXT = new Set(["txt", "csv", "json", "yaml", "yml", "md"]);
const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "webp", "gif"]);

export const ASSET_KINDS = [
	"all",
	"jacket",
	"low",
	"blur",
	"chart",
	"json",
	"music",
	"video",
	"avatar",
	"info",
	"collection",
	"art",
	"hidden",
	"other",
] as const;

export type AssetFilter = (typeof ASSET_KINDS)[number];

export function isPublicAssetKey(key: string): boolean {
	if (key.length === 0 || key.length > 512) return false;
	if (key.includes("\\") || key.includes("\0") || key.startsWith("/"))
		return false;
	const parts = key.split("/");
	if (parts.some((part) => part === "" || part === "." || part === ".."))
		return false;
	return PUBLIC_ASSET_PREFIXES.some(
		(prefix) => key.startsWith(prefix) && key.length > prefix.length,
	);
}

export type AssetTab = "files" | SideTab;
export const ASSET_TABS: readonly AssetTab[] = [
	"files",
	...SIDE_TREES.map((tree) => tree.tab),
];

const SIDE_ROOTS = SIDE_TREES.map((tree) => ({
	tab: tree.tab,
	root: new RegExp(
		`^${tree.prefix}/${tree.perApk ? "(?:[\\d.]+(?:-\\d+)?/)?" : ""}`,
	),
}));

function sideRoot(key: string): { tab: SideTab; root: string } | undefined {
	for (const { tab, root } of SIDE_ROOTS) {
		const hit = root.exec(key)?.[0];
		if (hit) return { tab, root: hit };
	}
	return undefined;
}

export function assetTab(key: string): AssetTab {
	return sideRoot(key)?.tab ?? "files";
}

export function splitTree(key: string): [root: string, rest: string] {
	const side = sideRoot(key);
	return side ? [side.root, key.slice(side.root.length)] : ["", key];
}

export function assetKind(key: string): AssetKind {
	const rest = splitTree(key)[1];
	for (const [kind, prefix] of Object.entries(KINDS) as [
		Exclude<AssetKind, "other">,
		string,
	][]) {
		if (!rest.startsWith(prefix)) continue;
		return kind !== "video" || assetExt(key) === "mp4" ? kind : "other";
	}
	return "other";
}

export function assetExt(key: string): string {
	const file = key.split("/").pop() ?? "";
	const dot = file.lastIndexOf(".");
	return dot >= 0 ? file.slice(dot + 1).toLowerCase() : "";
}

export function formatSize(size: number): string {
	if (size < 1024) return `${size} B`;
	if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
	return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function assetCanPreview(
	key: string,
): "image" | "text" | "audio" | "video" | false {
	const ext = assetExt(key);
	if (IMAGE_EXT.has(ext)) return "image";
	if (TEXT_EXT.has(ext)) return "text";
	if (ext === "ogg") return "audio";
	if (ext === "mp4") return "video";
	return false;
}

export function publicAssetUrl(
	base: string,
	key: string,
	version?: string,
): string {
	const root = base.replace(/\/+$/, "");
	const path = key
		.replace(/^\//, "")
		.split("/")
		.map(encodeURIComponent)
		.join("/");
	return `${root}/${path}${version ? `?v=${encodeURIComponent(version)}` : ""}`;
}

export function webpVariantKey(key: string): string | undefined {
	const k = key.replace(/^\//, "");
	if (!k.endsWith(".png")) return undefined;
	const [root, rest] = splitTree(k);
	if (
		!root &&
		(rest.startsWith("original_ill/ill/") ||
			rest.startsWith("original_ill/illLow/"))
	) {
		return `${k.slice(0, -4)}.webp`;
	}
	return undefined;
}

export function assetThumbKey(key: string): string {
	const [root, rest] = splitTree(key);
	if (rest.startsWith("original_ill/ill/"))
		return `${root}original_ill/illLow/${rest.slice("original_ill/ill/".length)}`;
	if (rest.startsWith("original_ill/illBlur/"))
		return `${root}original_ill/illLow/${rest.slice("original_ill/illBlur/".length)}`;
	if (rest.startsWith("music/"))
		return `${root}original_ill/illLow/${rest.slice("music/".length).replace(/\.ogg$/, ".png")}`;
	if (rest.startsWith("collection-art/") && !rest.endsWith("-tile.png"))
		return `${root}${rest.replace(/\.png$/, ".jpg")}`;
	return key;
}

export function readAssetPage(
	body: unknown,
	keep: (key: string) => boolean = isPublicAssetKey,
): {
	files: AssetFile[];
	cursor?: string;
} {
	if (!body || typeof body !== "object") return { files: [] };
	const rec = body as {
		result?: unknown;
		result_info?: { cursor?: unknown; is_truncated?: unknown };
	};
	const files: AssetFile[] = [];
	if (Array.isArray(rec.result)) {
		for (const row of rec.result) {
			if (!row || typeof row !== "object") continue;
			const key = (row as { key?: unknown }).key;
			const size = (row as { size?: unknown }).size;
			const etag = (row as { etag?: unknown }).etag;
			if (typeof key !== "string" || !keep(key)) continue;
			const v =
				typeof etag === "string"
					? etag
							.replace(/[^0-9a-f]/gi, "")
							.slice(0, 12)
							.toLowerCase()
					: "";
			files.push({
				key,
				size:
					typeof size === "number" && Number.isFinite(size) && size >= 0
						? size
						: 0,
				...(v.length >= 8 ? { v } : {}),
			});
		}
	}
	const info = rec.result_info;
	const cursor =
		info?.is_truncated === true && typeof info.cursor === "string"
			? info.cursor
			: undefined;
	return { files, cursor };
}

export function packOf(
	key: string,
): { stem: string; level: PackLevelName; folder: string } | undefined {
	const [dir, level = "", file = "", ...more] = splitTree(key)[1].split("/");
	const name = packLevelName(level);
	const suffix = `-${level}.pez`;
	if (dir !== "phira" || more.length || !name || !file.endsWith(suffix)) {
		return undefined;
	}
	const stem = file.slice(0, -suffix.length);
	return stem ? { stem, level: name, folder: level } : undefined;
}

export function chartJsonOf(
	key: string,
): { stem: string; level: PackLevelName } | undefined {
	const [dir, folder = "", file = "", ...more] = splitTree(key)[1].split("/");
	const level = file.endsWith(".json") ? file.slice(0, -".json".length) : "";
	const name = packLevelName(level);
	if (dir !== "chart" || more.length || !folder || !name) return undefined;
	return { stem: bareId(folder), level: name };
}
