import { createHash } from "node:crypto";
import { type BackgroundOption, backgroundOptions } from "@/phi/lib/catalog";
import { LEVEL, type LevelKind } from "@/phi/lib/const";
import { getInfo } from "@/phi/lib/get-info";
import { PHIRA_LEVELS } from "@/phi/lib/phira";
import { type AliasIndex, ensureAliases } from "./aliases";
import { type FoolsSong, foolsRows, foolsSummaries, loadFools } from "./fools";
import {
	loadRemoved,
	type RemovedSong,
	removedRows,
	removedSummaries,
} from "./removed";
import { ensureSongInfo } from "./song-info";

export type ChartCell = [number, number | null, label?: string];
export type ChartSummary = {
	id: string;
	song: string;
	composer: string;
	illustrator?: string;
	aliases?: string[];
	charts: Partial<Record<LevelKind | "SP", ChartCell>>;
	removed?: Record<string, RemovedCell>;
	gone?: true;
	special?: true;
	stem?: string;
};

export type RemovedCell = { from: string; label: string; notes: number | null };

export type ChartSnapshot = {
	rev: string;
	list: ChartSummary[];
	json: string;
	etag: string;
};

let snapshot: ChartSnapshot | undefined;

export function cellOf(
	chart: { difficulty?: unknown; combo?: unknown } | undefined,
): ChartCell | undefined {
	const difficulty = Number(chart?.difficulty);
	if (!chart || !Number.isFinite(difficulty) || difficulty <= 0) return;
	const notes = Number(chart.combo);
	return [difficulty, Number.isInteger(notes) && notes > 0 ? notes : null];
}

function chartsEtag(json: string): string {
	return `"charts-${createHash("sha1").update(json).digest("hex").slice(0, 16)}"`;
}

function build(aliases: AliasIndex["byId"]): ChartSummary[] {
	const byId = new Map<string, ChartSummary>();
	for (const song of [
		...Object.values(getInfo.ori_info),
		...Object.values(getInfo.sp_info),
	]) {
		const charts: ChartSummary["charts"] = {};
		let any = false;
		for (const level of LEVEL) {
			const cell = cellOf(song.chart?.[level]);
			if (!cell) continue;
			charts[level] = cell;
			any = true;
		}
		if (!any) continue;
		const seen = byId.get(song.id);
		if (seen) {
			seen.composer ||= song.composer || "";
			for (const level of LEVEL) {
				const cell = charts[level];
				if (cell && !seen.charts[level]) seen.charts[level] = cell;
			}
			continue;
		}
		const nicks = aliases.get(song.id);
		byId.set(song.id, {
			id: song.id,
			song: song.song,
			composer: song.composer || "",
			...(nicks?.length ? { aliases: nicks.map((a) => a.text) } : {}),
			charts,
			...(getInfo.ori_info[song.id] ? {} : { gone: true as const }),
		});
	}
	return [...byId.values()];
}

export function buildChartSnapshot(
	rev: string,
	aliases: AliasIndex["byId"],
): ChartSnapshot {
	const list = build(aliases);
	const json = JSON.stringify(list);
	return { rev, list, json, etag: chartsEtag(json) };
}

export async function chartCatalog(): Promise<
	ChartSnapshot & { aliases: AliasIndex }
> {
	const aliases = await ensureAliases();
	if (snapshot?.rev !== aliases.rev) {
		snapshot = buildChartSnapshot(aliases.rev, aliases.byId);
	}
	return { ...snapshot, aliases };
}

export type SideRows = {
	songs: readonly object[];
	rows: (aliases: AliasIndex["byId"]) => ChartSummary[];
};

let withSides:
	| {
			list: readonly ChartSummary[];
			aliases: AliasIndex["byId"];
			sides: readonly SideRows[];
			snapshot: Pick<ChartSnapshot, "json" | "etag">;
	  }
	| undefined;

export function withSideTrees(
	list: readonly ChartSummary[],
	aliases: AliasIndex["byId"],
	sides: readonly SideRows[],
): Pick<ChartSnapshot, "json" | "etag"> {
	if (
		withSides?.list === list &&
		withSides.aliases === aliases &&
		withSides.sides.length === sides.length &&
		withSides.sides.every((side, i) => side.songs === sides[i]?.songs)
	) {
		return withSides.snapshot;
	}
	const out = list.map((song) => {
		const by =
			getInfo.ori_info[song.id]?.illustrator ||
			getInfo.sp_info[song.id]?.illustrator;
		return by ? { ...song, illustrator: by } : song;
	});
	const at = new Map(out.map((song, i) => [song.id, i]));
	for (const extra of sides.flatMap((side) => side.rows(aliases))) {
		const i = at.get(extra.id) ?? out.length;
		const seen = out[i];
		if (!seen) {
			at.set(extra.id, i);
			out.push(extra);
			continue;
		}
		const add = PHIRA_LEVELS.filter(
			(level) => extra.charts[level] && !seen.charts[level],
		);
		if (!add.length && !extra.removed) continue;
		const charts = { ...seen.charts };
		for (const level of add) charts[level] = extra.charts[level];
		out[i] = {
			...seen,
			composer: seen.composer || extra.composer,
			charts,
			...(extra.removed
				? { removed: { ...seen.removed, ...extra.removed } }
				: {}),
			...(extra.gone ? { gone: true as const } : {}),
		};
	}
	const json = JSON.stringify(out);
	withSides = {
		list,
		aliases,
		sides,
		snapshot: { json, etag: chartsEtag(json) },
	};
	return withSides.snapshot;
}

export async function chartCatalogWithFools(): Promise<
	Pick<ChartSnapshot, "json" | "etag"> & { aliases: AliasIndex }
> {
	const [base, songs, removed] = await Promise.all([
		chartCatalog(),
		loadFools(),
		loadRemoved(),
	]);
	return {
		...withSideTrees(base.list, base.aliases.byId, [
			foolsRows(songs),
			removedRows(removed),
		]),
		aliases: base.aliases,
	};
}

export function withSideSongs(
	list: readonly ChartSummary[],
	sides: { removed: readonly RemovedSong[]; fools: readonly FoolsSong[] },
	aliases?: AliasIndex["byId"],
): ChartSummary[] {
	const gone = sides.removed.filter((s) => s.gone);
	const goneIds = new Set(gone.map((s) => s.id));
	const have = new Set(list.map((s) => s.id));
	const removedRows = removedSummaries(
		gone.filter((s) => !have.has(s.id)),
		aliases,
	);
	for (const s of removedRows) have.add(s.id);
	const specials = sides.fools.filter((s) => !have.has(s.id));
	return [
		...list.map((s) => (goneIds.has(s.id) ? { ...s, gone: true as const } : s)),
		...removedRows,
		...foolsSummaries(specials, aliases).map((row, i) => {
			const by = specials[i]?.illustrator;
			return {
				...row,
				...(by ? { illustrator: by } : {}),
				special: true as const,
			};
		}),
	];
}

let songsMemo:
	| {
			list: readonly ChartSummary[];
			removed: readonly RemovedSong[];
			fools: readonly FoolsSong[];
			snapshot: ChartSnapshot;
	  }
	| undefined;

export async function songCatalog(): Promise<
	ChartSnapshot & { aliases: AliasIndex }
> {
	const [base, removed, fools] = await Promise.all([
		chartCatalog(),
		loadRemoved(),
		loadFools(),
	]);
	if (
		songsMemo?.list !== base.list ||
		songsMemo.removed !== removed ||
		songsMemo.fools !== fools
	) {
		const list = withSideSongs(
			base.list,
			{ removed, fools },
			base.aliases.byId,
		);
		const json = JSON.stringify(list);
		songsMemo = {
			list: base.list,
			removed,
			fools,
			snapshot: { rev: base.rev, list, json, etag: chartsEtag(json) },
		};
	}
	return { ...songsMemo.snapshot, aliases: base.aliases };
}

let backgroundsMemo:
	| {
			options: readonly BackgroundOption[];
			json: string;
			etag: string;
	  }
	| undefined;

export async function backgroundCatalog(): Promise<{
	json: string;
	etag: string;
}> {
	await ensureSongInfo();
	const options = backgroundOptions();
	if (backgroundsMemo?.options !== options) {
		const json = JSON.stringify(options);
		backgroundsMemo = { options, json, etag: chartsEtag(json) };
	}
	return { json: backgroundsMemo.json, etag: backgroundsMemo.etag };
}

export function chartCell(id: string, rank: string): ChartCell | undefined {
	return cellOf(getInfo.raw(id)?.chart?.[rank]);
}
