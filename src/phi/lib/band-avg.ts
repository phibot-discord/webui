import { runInBackground } from "@/server/background";
import { logger } from "@/server/logger";
import type { Kv } from "@/server/sdk";
import { kvKey } from "./const";
import { bandKey, type RksBand, readKv } from "./leaderboard";
import { evictOldest } from "./lru";

type AccAvgCell = { accAvg: number | null; count?: number };
export type AccAvgMap = Record<
	string,
	Record<string, AccAvgCell | undefined> | undefined
>;
export type AvgQuery = { songIds: string[] } & RksBand;
type KvLike = Pick<Kv, "get" | "set">;

const REFRESH_MS = 6 * 60 * 60 * 1000;
const KEEP_MS = 24 * 60 * 60 * 1000;
const EMPTY_MS = 10 * 60 * 1000;
const REREAD_MS = 5 * 60 * 1000;
const BANDS_MAX = 64;

type SongAvg = [at: number, levels: Record<string, number>];
type Band = {
	songs: Map<string, SongAvg>;
	readAt: number;
	reading?: Promise<void>;
};

const bands = new Map<string, Band>();

export function resetBandAvgForTest() {
	bands.clear();
}

function bandFor(name: string): Band {
	const band = bands.get(name) ?? { songs: new Map(), readAt: 0 };
	bands.delete(name);
	bands.set(name, band);
	evictOldest(bands, BANDS_MAX);
	return band;
}

function usable(row: SongAvg | undefined, maxAgeMs: number): boolean {
	if (!row) return false;
	const limit = Object.keys(row[1]).length
		? maxAgeMs
		: Math.min(maxAgeMs, EMPTY_MS);
	return Date.now() - row[0] < limit;
}

function numbersOf(raw: unknown): Record<string, number> {
	if (!raw || typeof raw !== "object") return {};
	return Object.fromEntries(
		Object.entries(raw).filter(
			(e): e is [string, number] =>
				typeof e[1] === "number" && Number.isFinite(e[1]),
		),
	);
}

function parseSongs(blob: unknown): Array<[string, SongAvg]> {
	const { v, songs } = (blob ?? {}) as { v?: unknown; songs?: unknown };
	if (v !== 1 || !songs || typeof songs !== "object") return [];
	return Object.entries(songs).flatMap(([id, row]): [string, SongAvg][] =>
		Array.isArray(row) && Number.isFinite(row[0])
			? [[id, [Number(row[0]), numbersOf(row[1])]]]
			: [],
	);
}

function merge(band: Band, rows: Array<[string, SongAvg]>) {
	for (const [id, row] of rows) {
		const had = band.songs.get(id);
		if (!had || had[0] < row[0]) band.songs.set(id, row);
	}
}

function readBand(band: Band, key: string, db: KvLike): Promise<void> {
	if (band.reading && Date.now() - band.readAt < REREAD_MS) return band.reading;
	band.readAt = Date.now();
	band.reading = readKv<unknown>(db, key).then((blob) =>
		merge(band, parseSongs(blob)),
	);
	return band.reading;
}

async function writeBand(band: Band, key: string, db: KvLike) {
	merge(band, parseSongs(await readKv<unknown>(db, key)));
	const songs = Object.fromEntries(
		[...band.songs].filter(([, row]) => usable(row, KEEP_MS)),
	);
	await db.set(key, JSON.stringify({ v: 1, songs }), KEEP_MS);
}

function rowFrom(res: AccAvgMap, id: string): SongAvg {
	const cells = res[id] ?? res[id.replace(/\.0$/, "")] ?? {};
	return [
		Date.now(),
		numbersOf(
			Object.fromEntries(
				Object.entries(cells).map(([level, cell]) => [level, cell?.accAvg]),
			),
		),
	];
}

export async function bandAverages(
	{ songIds, ...range }: AvgQuery,
	fetchAvg: (params: AvgQuery) => Promise<AccAvgMap | null>,
	db?: KvLike,
): Promise<AccAvgMap | null> {
	const name = bandKey(range);
	const key = kvKey("lb", "avg", "v1", name);
	const band = bandFor(name);
	const lacking = (maxAgeMs: number) =>
		songIds.filter((id) => !usable(band.songs.get(id), maxAgeMs));
	if (db && lacking(REFRESH_MS).length) await readBand(band, key, db);

	const load = async (ids: string[]) => {
		const res = await fetchAvg({ songIds: ids, ...range });
		if (!res) return false;
		merge(
			band,
			ids.map((id) => [id, rowFrom(res, id)]),
		);
		if (db) {
			runInBackground(writeBand(band, key, db), (err) =>
				logger.warn(
					`band averages not stored: ${err instanceof Error ? err.message : err}`,
				),
			);
		}
		return true;
	};
	const due = lacking(REFRESH_MS);
	if (lacking(KEEP_MS).length) {
		if (!(await load(due))) return null;
	} else if (due.length) {
		runInBackground(load(due), (err) =>
			logger.warn(
				`band averages not refreshed: ${err instanceof Error ? err.message : err}`,
			),
		);
	}
	return Object.fromEntries(
		songIds.map((id) => [
			id,
			Object.fromEntries(
				Object.entries(band.songs.get(id)?.[1] ?? {}).map(([level, accAvg]) => [
					level,
					{ accAvg },
				]),
			),
		]),
	);
}
