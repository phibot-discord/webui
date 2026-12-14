import { LEVEL_NUM, type LevelKind } from "./const";
import { LevelRecordInfo } from "./level-record";
import {
	editedRow,
	keepBetterEdits,
	type ManualRecord,
	parseSaveEdits,
	rankingScoreOf,
	type ScoreRow,
	type SyncedLookup,
	type SyncedRecord,
} from "./manual-score";
import type { Save } from "./save";

type RawRecords = Record<string, unknown> | undefined;

export function rawLookup(gameRecord: unknown): SyncedLookup {
	const rows = (
		gameRecord && typeof gameRecord === "object" ? gameRecord : undefined
	) as RawRecords;
	return (id: string, rank: LevelKind) => {
		if (!rows || !Object.hasOwn(rows, id)) return undefined;
		const list = rows[id];
		if (!Array.isArray(list)) return undefined;
		const row = list[LEVEL_NUM[rank] ?? -1] as ScoreRow | null | undefined;
		if (!row || typeof row !== "object") return undefined;
		return {
			acc: Number(row.acc) || 0,
			score: Number(row.score) || 0,
			fc: Boolean(row.fc),
		};
	};
}

export function saveLookup(save: Save): SyncedLookup {
	return (id: string, rank: LevelKind) =>
		save.gameRecord[id]?.[LEVEL_NUM[rank] ?? -1] ?? undefined;
}

export function liveSaveEdits(save: Save): {
	records: ManualRecord[];
	updatedAt: string;
} {
	const edits = parseSaveEdits(save.manualEdits);
	if (!edits) return { records: [], updatedAt: "" };
	return {
		records: keepBetterEdits(edits.records, saveLookup(save)),
		updatedAt: edits.updatedAt,
	};
}

export function syncedRecords(save: Save): SyncedRecord[] {
	const out: SyncedRecord[] = [];
	for (const id of Object.keys(save.gameRecord)) {
		save.gameRecord[id]?.forEach((row, level) => {
			if (level > 3 || !row?.score || !row.difficulty) return;
			out.push({
				id,
				rank: row.rank as LevelKind,
				acc: row.acc,
				score: row.score,
				...(row.fc ? { fc: true } : {}),
				...(row.song ? { song: row.song } : {}),
				difficulty: row.difficulty,
			});
		});
	}
	return out;
}

export function applySaveEdits(save: Save): ManualRecord[] {
	const live = liveSaveEdits(save);
	if (!live.records.length) return [];
	for (const rec of live.records) {
		const level = LEVEL_NUM[rec.rank];
		if (level == null) continue;
		const rows = save.gameRecord[rec.id] ?? [];
		save.gameRecord[rec.id] = rows;
		rows[level] = new LevelRecordInfo(editedRow(rec), rec.id, level);
	}
	save.sortedRecord = undefined;
	save.saveInfo.summary.rankingScore = rankingScoreOf(save.getRecord());
	save.handEntered = {
		rev: `${Date.parse(live.updatedAt) || 0}.${live.records.length}`,
		count: live.records.length,
	};
	return live.records;
}
