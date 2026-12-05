import { join } from "node:path";
import { exists, readFileAsync } from "@/server/vfs";
import { logger } from "../logger";
import { appRoot } from "../paths";
import type { FontEntry } from "../sdk";

export const PHI_FONT_FILES: Record<string, string> = {
	"phi.woff2": "PHI",
	"吞弥恰俊.woff2": "吞弥恰俊",
	"HIMALAYA.woff2": "HIMALAYA",
	"NotoSans-Regular.woff2": "NOTO",
	"NotoSansSymbols2.woff2": "NotoSansSymbols2",
	"NotoSansArabic.woff2": "NotoSansArabic",
	"NotoSansJP.woff2": "NotoSansJP",
	"Aldrich-Regular.woff2": "Aldrich",
	"NotoSansKannada.woff2": "NotoSansKannada",
	"NotoSansCanadianAboriginal.woff2": "NotoSansCanadianAboriginal",
	"NotoSansMath-Regular.woff2": "NotoSansMath-Regular",
	"noto-sans-sc-400.woff2": "NotoSansSC",
};

const APP_FONTS = new Set(["noto-sans-sc-400.woff2"]);

export const PHI_FONT_FAMILIES = [
	"NotoSansSC",
	"PHI",
	"Aldrich",
	"NotoSansJP",
	"NOTO",
	"NotoSansArabic",
	"NotoSansSymbols2",
	"NotoSansKannada",
	"NotoSansCanadianAboriginal",
	"HIMALAYA",
	"吞弥恰俊",
	"NotoSansMath-Regular",
] as const;

export function appFontDir(): string {
	return join(/*turbopackIgnore: true*/ appRoot(), "src/fonts");
}

async function readFont(
	dirs: string[],
	name: string,
): Promise<Buffer | undefined> {
	for (const dir of dirs) {
		const file = join(dir, name);
		try {
			if (exists(file)) return await readFileAsync(file);
		} catch {}
	}
	return undefined;
}

export async function loadFontsFromDir(
	dir: string,
	map: Record<string, string> = PHI_FONT_FILES,
	appDir = appFontDir(),
): Promise<FontEntry[]> {
	const entries = Object.entries(map);
	const data = await Promise.all(
		entries.map(([name]) =>
			readFont(APP_FONTS.has(name) ? [appDir, dir] : [dir, appDir], name),
		),
	);
	const out: FontEntry[] = [];
	entries.forEach(([name, family], i) => {
		const bytes = data[i];
		if (!bytes) {
			logger.warn(`font miss ${name}`);
			return;
		}
		out.push({
			name: family,
			data: bytes,
			weight: 400,
			style: "normal",
			generic:
				family === "PHI" || family === "NotoSansSC" ? "sans-serif" : undefined,
		});
	});
	if (!out.some((f) => f.name === "PHI")) {
		logger.error("PHI font missing — CJK will render as missing glyphs");
	} else {
		logger.ok(`fonts ${out.map((f) => f.name).join(", ")}`);
	}
	return out;
}
