import type { ChartCell, ChartSummary } from "@/server/charts";

export type { ChartCell, ChartSummary } from "@/server/charts";

export const CHART_LEVELS = ["EZ", "HD", "IN", "AT", "SP"] as const;
export type ChartLevel = (typeof CHART_LEVELS)[number];

export type ChartRef = { id: string; rank: ChartLevel };

export function bareId(id: string): string {
	return id.replace(/\.0$/, "");
}

const inGameMemo = new WeakMap<readonly ChartSummary[], ChartSummary[]>();

export function inGameSongs(list: readonly ChartSummary[]): ChartSummary[] {
	let out = inGameMemo.get(list);
	if (!out) {
		out = list.filter((song) => !song.gone);
		inGameMemo.set(list, out);
	}
	return out;
}

const SCORED_LEVELS: readonly string[] = ["EZ", "HD", "IN", "AT"];
const PACK_LEVEL = /^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$/;

export type PackLevel = string;

export function isPackLevel(v: string): boolean {
	return v.length <= 32 && PACK_LEVEL.test(v);
}

export function isChartId(v: string): boolean {
	if (v.length < 1 || v.length > 160 || v === "." || v === "..") return false;
	for (let i = 0; i < v.length; i++) {
		const c = v.charCodeAt(i);
		if (c < 0x20 || c === 0x7f || c === 0x2f || c === 0x5c) return false;
	}
	return true;
}

export function isExtraPackLevel(v: string): boolean {
	return isPackLevel(v) && !SCORED_LEVELS.includes(v);
}

export type PackLevelName = { base?: ChartLevel; tag: string; label: string };

export function packLevelName(level: string): PackLevelName | undefined {
	if (!isPackLevel(level)) return undefined;
	const [head = "", ...rest] = level.split("_");
	const base = CHART_LEVELS.find((l) => l === head);
	return base
		? { base, tag: rest.join(" "), label: level.replaceAll("_", " ") }
		: { tag: "", label: level.replaceAll("_", " ") };
}

export type CatalogKind = "scored" | "fools" | "songs";

const CATALOG_URL: Record<CatalogKind, string> = {
	scored: "/api/charts",
	fools: "/api/charts?fools=1",
	songs: "/api/charts?songs=1",
};

const pending: Partial<Record<CatalogKind, Promise<ChartSummary[]>>> = {};

export function loadChartCatalog(
	slot: CatalogKind = "scored",
): Promise<ChartSummary[]> {
	if (!pending[slot]) {
		pending[slot] = fetch(CATALOG_URL[slot])
			.then(async (res) => {
				if (!res.ok) throw new Error(`charts ${res.status}`);
				return (await res.json()) as ChartSummary[];
			})
			.catch((err) => {
				pending[slot] = undefined;
				throw err;
			});
	}
	return pending[slot];
}

export function cellLabel(cell: ChartCell): string {
	return cell[2] ?? cell[0].toFixed(1);
}

export function findChart(
	list: ChartSummary[],
	ref: ChartRef,
):
	| { song: ChartSummary; difficulty: number; notes: number | null }
	| undefined {
	const song = list.find((s) => s.id === ref.id);
	const cell = song?.charts[ref.rank];
	if (!song || !cell) return;
	return { song, difficulty: cell[0], notes: cell[1] };
}
