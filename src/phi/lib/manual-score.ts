/** "No account" mode: hand-typed scores; pure helpers shared by the browser editor and the server */

import { LEVEL, type LevelKind } from "./const";
import { fCompute } from "./fcompute";

export const MANUAL_MAX_RECORDS = 2000;
export const MANUAL_NAME_MAX = 32;
export const MANUAL_INTRO_MAX = 200;
export const MANUAL_CHALLENGE_MIN_SUM = 3;
export const MANUAL_CHALLENGE_MAX_SUM = 54;

export type ManualRecord = {
	id: string;
	rank: LevelKind;
	acc: number;
	score?: number;
	fc?: boolean;
};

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

/** A typed accuracy: up to three integer digits and six decimals, 0–100 */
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

/** In-game RKS: three best AP charts plus the best 27 overall, over 30 */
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
