import { v1Body } from "@/lib/parse";
import { jsonLoader } from "./manifest";
import { ILL_PREFIX } from "./r2";

export type IllLevels = Map<string, string[]>;

const JACKET_LEVELS = ["EZ", "HD", "IN", "AT"] as const;

const manifest = jsonLoader(
	() => ILL_LEVELS_KEY,
	parseIllLevels,
	new Map() as IllLevels,
);

export function resetIllLevelsForTest() {
	manifest.reset();
}

export const ILL_LEVELS_KEY = `${ILL_PREFIX}/levels.json`;

export function parseIllLevels(raw: unknown): IllLevels {
	const out: IllLevels = new Map();
	const body = v1Body(raw);
	if (!body) return out;
	if (!body.songs || typeof body.songs !== "object") return out;
	for (const [id, list] of Object.entries(body.songs)) {
		if (!Array.isArray(list)) continue;
		const levels = JACKET_LEVELS.filter((level) => list.includes(level));
		if (id.trim() && levels.length) out.set(id.trim(), levels);
	}
	return out;
}

export function loadIllLevels(): Promise<IllLevels> {
	return manifest.load();
}
