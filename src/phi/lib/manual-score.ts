import { LEVEL, type LevelKind } from "./const";
import { fCompute } from "./fcompute";

export const MANUAL_MAX_RECORDS = 2000;
export const MANUAL_NAME_MAX = 32;
export const MANUAL_INTRO_MAX = 200;
export const MANUAL_CHALLENGE_MIN_SUM = 3;
export const MANUAL_CHALLENGE_MAX_SUM = 54;
export const SAVE_EDITS_MAX = 1000;

export type ManualRecord = {
	id: string;
	rank: LevelKind;
	acc: number;
	score?: number;
	fc?: boolean;
};

export type SyncedRecord = ManualRecord & { song?: string; difficulty: number };

export type ManualSaveData = {
	v: 1;
	playerId: string;
	records: ManualRecord[];
	updatedAt: string;
	rks: number;
	challengeModeRank?: number;
	avatar?: string;
	selfIntro?: string;
};

export type SaveEdits = {
	v: 1;
	records: ManualRecord[];
	updatedAt: string;
};

export type ScoreRow = { acc: number; score: number; fc?: boolean | number };

export type SyncedLookup = (
	id: string,
	rank: LevelKind,
) => ScoreRow | null | undefined;

export function manualRecordKey(id: string, rank: string) {
	return `${id}|${rank}`;
}

export function isLevelKind(v: unknown): v is LevelKind {
	return (LEVEL as readonly string[]).includes(String(v));
}

export function roundAcc(acc: number) {
	return Math.round(acc * 1e6) / 1e6;
}

export function validAcc(v: unknown): v is number {
	return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;
}

export function parseAcc(raw: string): number | undefined {
	if (!/^\d{1,3}(\.\d{0,6})?$/.test(raw)) return;
	const n = Number(raw);
	return validAcc(n) ? roundAcc(n) : undefined;
}

export function validScore(v: unknown): v is number {
	return (
		typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1_000_000
	);
}

export function validChallengeRank(v: unknown): v is number {
	if (typeof v !== "number" || !Number.isInteger(v)) return false;
	if (v === 0) return true;
	const tier = Math.floor(v / 100);
	const sum = v % 100;
	return (
		tier >= 1 &&
		tier <= 5 &&
		sum >= MANUAL_CHALLENGE_MIN_SUM &&
		sum <= MANUAL_CHALLENGE_MAX_SUM
	);
}

export function cleanSelfIntro(raw: unknown): string {
	if (typeof raw !== "string") return "";
	return raw
		.replace(/[<>]/g, "")
		.replace(/\r\n?/g, "\n")
		.trim()
		.slice(0, MANUAL_INTRO_MAX)
		.trim();
}

export function estimateScore(acc: number, fc: boolean) {
	if (acc <= 0) return 0;
	if (acc >= 100) return 1_000_000;
	const judge = (acc / 100) * 900_000;
	const combo = fc ? 100_000 : (acc / 100) * 100_000;
	return Math.round(judge + combo);
}

export function effectiveScore(
	rec: Pick<ManualRecord, "acc" | "score" | "fc">,
) {
	return rec.score || estimateScore(rec.acc, rec.fc === true || rec.acc >= 100);
}

export function editedRow(rec: Pick<ManualRecord, "acc" | "score" | "fc">): {
	acc: number;
	score: number;
	fc: boolean;
} {
	return {
		acc: rec.acc,
		score: effectiveScore(rec),
		fc: rec.fc === true || rec.acc >= 100,
	};
}

export function recordBeats(next: ScoreRow, prev: ScoreRow): boolean {
	const nextAcc = Number(next.acc) || 0;
	const prevAcc = Number(prev.acc) || 0;
	if (Math.abs(nextAcc - prevAcc) > 1e-6) return nextAcc > prevAcc;
	const nextScore = Number(next.score) || 0;
	const prevScore = Number(prev.score) || 0;
	if (nextScore !== prevScore) return nextScore > prevScore;
	return Boolean(next.fc) && !prev.fc;
}

export function keepBetterEdits(
	records: readonly ManualRecord[],
	synced: SyncedLookup,
): ManualRecord[] {
	return records.filter((rec) => {
		const prev = synced(rec.id, rec.rank);
		if (!prev || !(Number(prev.score) > 0)) return true;
		return recordBeats(editedRow(rec), prev);
	});
}

export function parseManualRecord(raw: unknown): ManualRecord | undefined {
	if (!raw || typeof raw !== "object") return;
	const r = raw as Record<string, unknown>;
	if (typeof r.id !== "string" || !r.id) return;
	if (!isLevelKind(r.rank) || !validAcc(r.acc)) return;
	const rec: ManualRecord = { id: r.id, rank: r.rank, acc: roundAcc(r.acc) };
	if (validScore(r.score) && r.score > 0) rec.score = r.score;
	if (r.fc === true || rec.acc >= 100) rec.fc = true;
	return rec;
}

export function parseSaveEdits(raw: unknown): SaveEdits | undefined {
	if (!raw || typeof raw !== "object") return;
	const o = raw as Record<string, unknown>;
	if (o.v !== 1 || !Array.isArray(o.records)) return;
	const seen = new Set<string>();
	const records: ManualRecord[] = [];
	for (const row of o.records.slice(0, SAVE_EDITS_MAX)) {
		const rec = parseManualRecord(row);
		if (!rec) continue;
		const key = manualRecordKey(rec.id, rec.rank);
		if (seen.has(key)) continue;
		seen.add(key);
		records.push(rec);
	}
	if (!records.length) return;
	return {
		v: 1,
		records,
		updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : "",
	};
}

export function rankingScoreOf(rows: { acc: number; rks: number }[]) {
	const sorted = rows
		.filter((r) => Number.isFinite(r.rks))
		.sort((a, b) => b.rks - a.rks);
	let sum = 0;
	let phi = 0;
	for (const r of sorted) {
		if (phi >= 3) break;
		if (r.acc >= 100) {
			sum += r.rks;
			phi += 1;
		}
	}
	for (let i = 0; i < 27 && i < sorted.length; i++) sum += sorted[i]!.rks;
	return sum / 30;
}

export function chartRks(acc: number, difficulty: number) {
	return fCompute.rks(acc, difficulty);
}
