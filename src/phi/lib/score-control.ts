export const MAX_SCORE = 1_000_000;
export const MAX_NOTES = 5000;
export const SCORE_TOLERANCE = 1;
const JUDGE_BASE = 900_000;
const COMBO_BASE = 100_000;
const GOOD_WEIGHT = 0.65;

export type ScoreMode = "normal" | "challenge";

export type ScorePlan = {
	perfect: number;
	good: number;
	badMiss: number;
	maxCombo: number;
	acc: number;
	exact: number;
	delta: number;
};

export type ScorePlanResult = {
	plans: ScorePlan[];
	nearest?: { below?: number; above?: number };
};

export function accuracyOf(perfect: number, good: number, total: number) {
	if (total <= 0) return 0;
	return ((perfect + GOOD_WEIGHT * good) / total) * 100;
}

function judgePart(
	perfect: number,
	good: number,
	total: number,
	mode: ScoreMode,
) {
	const base = mode === "challenge" ? MAX_SCORE : JUDGE_BASE;
	return ((perfect + GOOD_WEIGHT * good) / total) * base;
}

export function exactScore(
	perfect: number,
	good: number,
	maxCombo: number,
	total: number,
	mode: ScoreMode = "normal",
) {
	if (total <= 0) return 0;
	const judge = judgePart(perfect, good, total, mode);
	if (mode === "challenge") return judge;
	return judge + (maxCombo / total) * COMBO_BASE;
}

export function comboFeasible(
	perfect: number,
	good: number,
	badMiss: number,
	maxCombo: number,
	total: number,
) {
	const hit = perfect + good;
	if (badMiss === 0) return maxCombo === total;
	if (maxCombo < 0 || maxCombo > hit) return false;
	return maxCombo >= Math.ceil(hit / (badMiss + 1));
}

function validNotes(total: unknown): total is number {
	return (
		typeof total === "number" &&
		Number.isInteger(total) &&
		total > 0 &&
		total <= MAX_NOTES
	);
}

function validTarget(target: unknown): target is number {
	return (
		typeof target === "number" &&
		Number.isInteger(target) &&
		target >= 0 &&
		target <= MAX_SCORE
	);
}

export function hitsTarget(exact: number, target: number) {
	return Math.abs(exact - target) < SCORE_TOLERANCE;
}

function plan(
	perfect: number,
	good: number,
	total: number,
	maxCombo: number,
	exact: number,
	target: number,
): ScorePlan {
	return {
		perfect,
		good,
		badMiss: total - perfect - good,
		maxCombo,
		acc: accuracyOf(perfect, good, total),
		exact,
		delta: exact - target,
	};
}

/**
 * Normal mode exact score:
 *   exact * total = 900_000 * p + 585_000 * g + 100_000 * c = 5_000 * E
 * where E = 180*p + 117*g + 20*c.
 * Taking mod 20 gives 117*g ≡ E (mod 20) => g ≡ 13*E (mod 20), and
 * 9*p + c = K = (E - 117*g) / 20.
 * Iterating E by |delta|, then g ascending (step 20), then p outward from K/10
 * emits every feasible plan in exact canonical sort order with zero .sort().
 */
const NORMAL_STEP = 5_000;
const CHALLENGE_STEP = 50_000;

function candidateUnits(total: number, target: number, step: number): number[] {
	const lo = Math.floor(((target - SCORE_TOLERANCE) * total) / step);
	const hi = Math.ceil(((target + SCORE_TOLERANCE) * total) / step);
	const out: number[] = [];
	const targetScaled = target * total;
	const bound = SCORE_TOLERANCE * total;
	for (let e = Math.max(0, lo); e <= hi; e++) {
		// Include exact boundary because IEEE-754 exactScore() can round 1 ULP inside tolerance
		if (Math.abs(step * e - targetScaled) <= bound) {
			out.push(e);
		}
	}
	out.sort(
		(a, b) =>
			Math.abs(step * a - targetScaled) - Math.abs(step * b - targetScaled),
	);
	return out;
}

function emitNormalUnit(
	total: number,
	target: number,
	E: number,
	out: ScorePlan[] | null,
): boolean {
	const onBoundary =
		Math.abs(NORMAL_STEP * E - target * total) === SCORE_TOLERANCE * total;
	const baseExact = (NORMAL_STEP * E) / total;
	const gStart = (((13 * E) % 20) + 20) % 20;
	const gMax = Math.min(total, Math.floor(E / 117));
	let found = false;
	for (let g = gStart; g <= gMax; g += 20) {
		const K = (E - 117 * g) / 20;
		const pLo = Math.max(0, Math.ceil((K - g) / 10));
		const pHi = Math.min(total - g, Math.floor(K / 9));
		if (pLo > pHi) continue;
		const pMid = Math.round(K / 10);
		let pR = Math.max(pLo, pMid);
		let pL = Math.min(pHi, pMid - 1);
		while (pR <= pHi || pL >= pLo) {
			let p: number;
			if (pR > pHi) {
				p = pL--;
			} else if (pL < pLo) {
				p = pR++;
			} else {
				const dR = Math.abs(10 * pR - K);
				const dL = Math.abs(10 * pL - K);
				// Tie on |p - c| prefers larger perfect (pR > pL)
				p = dR <= dL ? pR++ : pL--;
			}
			const c = K - 9 * p;
			if (!comboFeasible(p, g, total - p - g, c, total)) continue;
			const exact = onBoundary
				? exactScore(p, g, c, total, "normal")
				: baseExact;
			if (onBoundary && !hitsTarget(exact, target)) continue;
			if (!out) return true;
			found = true;
			out.push(plan(p, g, total, c, exact, target));
		}
	}
	return found;
}

function emitChallengeUnit(
	total: number,
	target: number,
	E: number,
	out: ScorePlan[] | null,
): boolean {
	const onBoundary =
		Math.abs(CHALLENGE_STEP * E - target * total) === SCORE_TOLERANCE * total;
	const baseExact = (CHALLENGE_STEP * E) / total;
	// 20*p + 13*g = E => g ≡ 17*E (mod 20)
	const gStart = (((17 * E) % 20) + 20) % 20;
	const gMax = Math.min(total, Math.floor(E / 13));
	let found = false;
	for (let g = gStart; g <= gMax; g += 20) {
		const p = (E - 13 * g) / 20;
		if (p < 0 || p + g > total) continue;
		const exact = onBoundary
			? exactScore(p, g, p + g, total, "challenge")
			: baseExact;
		if (onBoundary && !hitsTarget(exact, target)) continue;
		if (!out) return true;
		found = true;
		out.push(plan(p, g, total, p + g, exact, target));
	}
	return found;
}

function compareTie(a: ScorePlan, b: ScorePlan, mode: ScoreMode): number {
	if (a.good !== b.good) return a.good - b.good;
	if (mode === "normal") {
		const ca = Math.abs(a.perfect - a.maxCombo);
		const cb = Math.abs(b.perfect - b.maxCombo);
		if (ca !== cb) return ca - cb;
	}
	return b.perfect - a.perfect;
}

function mergeTwo(
	a: ScorePlan[],
	b: ScorePlan[],
	mode: ScoreMode,
): ScorePlan[] {
	const out: ScorePlan[] = new Array(a.length + b.length);
	let i = 0;
	let j = 0;
	let k = 0;
	while (i < a.length && j < b.length) {
		out[k++] = compareTie(a[i]!, b[j]!, mode) <= 0 ? a[i++]! : b[j++]!;
	}
	while (i < a.length) out[k++] = a[i++]!;
	while (j < b.length) out[k++] = b[j++]!;
	return out;
}

function collect(total: number, target: number, mode: ScoreMode): ScorePlan[] {
	if (target === 0) return [plan(0, 0, total, 0, 0, 0)];
	const step = mode === "challenge" ? CHALLENGE_STEP : NORMAL_STEP;
	const emit = mode === "challenge" ? emitChallengeUnit : emitNormalUnit;
	const units = candidateUnits(total, target, step);
	if (units.length === 0) return [];
	const targetScaled = target * total;
	if (
		units.length === 2 &&
		Math.abs(step * units[0]! - targetScaled) ===
			Math.abs(step * units[1]! - targetScaled)
	) {
		const a: ScorePlan[] = [];
		const b: ScorePlan[] = [];
		emit(total, target, units[0]!, a);
		emit(total, target, units[1]!, b);
		return mergeTwo(a, b, mode);
	}
	const out: ScorePlan[] = [];
	for (const e of units) emit(total, target, e, out);
	return out;
}

function hasAnyPlan(total: number, target: number, mode: ScoreMode): boolean {
	if (target === 0) return true;
	const step = mode === "challenge" ? CHALLENGE_STEP : NORMAL_STEP;
	const emit = mode === "challenge" ? emitChallengeUnit : emitNormalUnit;
	for (const e of candidateUnits(total, target, step)) {
		if (emit(total, target, e, null)) return true;
	}
	return false;
}

const NEAREST_SPAN = 400;

function nearest(total: number, target: number, mode: ScoreMode) {
	let below: number | undefined;
	let above: number | undefined;
	for (let d = 1; d <= NEAREST_SPAN && (below == null || above == null); d++) {
		if (below == null && target - d >= 0 && hasAnyPlan(total, target - d, mode))
			below = target - d;
		if (
			above == null &&
			target + d <= MAX_SCORE &&
			hasAnyPlan(total, target + d, mode)
		)
			above = target + d;
	}
	return below == null && above == null ? undefined : { below, above };
}

export function planScore(
	total: number,
	target: number,
	mode: ScoreMode = "normal",
): ScorePlanResult {
	if (!validNotes(total) || !validTarget(target)) return { plans: [] };
	const plans = collect(total, target, mode);
	if (plans.length) return { plans };
	return { plans: [], nearest: nearest(total, target, mode) };
}

export type AccuracyBudgetRow = {
	badMiss: number;
	maxGood: number;
	perfect: number;
	acc: number;
	challengeScore: number;
};

export type AccuracyBudgetResult = {
	total: number;
	targetAcc: number;
	maxGoodsFc: number;
	maxBadMiss: number;
	rows: AccuracyBudgetRow[];
	truncated: boolean;
};

const BUDGET_ROWS_MAX = 50;
const GOOD_LOSS = 1 - GOOD_WEIGHT;

/** Computes the (bad/miss, max good) frontier that still reaches `targetAcc`% on a chart with `total` notes */
export function planAccuracy(
	total: number,
	targetAcc: number,
): AccuracyBudgetResult | undefined {
	if (
		!validNotes(total) ||
		!Number.isFinite(targetAcc) ||
		targetAcc < 0 ||
		targetAcc > 100
	) {
		return undefined;
	}
	const maxLoss = total * (1 - targetAcc / 100);
	const maxBadMiss = Math.min(total, Math.max(0, Math.floor(maxLoss + 1e-9)));
	const rowLimit = Math.min(maxBadMiss, BUDGET_ROWS_MAX - 1);
	const rows: AccuracyBudgetRow[] = [];
	for (let badMiss = 0; badMiss <= rowLimit; badMiss++) {
		let maxGood = Math.min(
			total - badMiss,
			Math.max(0, Math.floor((maxLoss - badMiss) / GOOD_LOSS + 1e-9)),
		);
		while (
			maxGood > 0 &&
			accuracyOf(total - badMiss - maxGood, maxGood, total) + 1e-9 < targetAcc
		) {
			maxGood--;
		}
		const perfect = total - badMiss - maxGood;
		const acc = accuracyOf(perfect, maxGood, total);
		if (acc + 1e-9 < targetAcc) break;
		rows.push({
			badMiss,
			maxGood,
			perfect,
			acc,
			challengeScore: Math.round(
				exactScore(perfect, maxGood, total - badMiss, total, "challenge"),
			),
		});
	}
	const fcRow = rows[0];
	return {
		total,
		targetAcc,
		maxGoodsFc: fcRow ? fcRow.maxGood : 0,
		maxBadMiss,
		rows,
		truncated: maxBadMiss >= BUDGET_ROWS_MAX,
	};
}
