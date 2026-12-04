import assert from "node:assert/strict";
import test from "node:test";
import {
	accuracyOf,
	comboFeasible,
	exactScore,
	hitsTarget,
	MAX_SCORE,
	planAccuracy,
	planScore,
	SCORE_TOLERANCE,
	type ScoreMode,
} from "./score-control";

function checkPlans(total: number, target: number, mode: ScoreMode) {
	const { plans } = planScore(total, target, mode);
	for (const p of plans) {
		assert.equal(p.perfect + p.good + p.badMiss, total);
		const exact = exactScore(p.perfect, p.good, p.maxCombo, total, mode);
		assert.ok(Math.abs(p.exact - exact) < 1e-9);
		assert.ok(Math.abs(p.exact - target) < SCORE_TOLERANCE);
		assert.ok(Math.abs(p.delta - (exact - target)) < 1e-9);
		if (mode === "normal") {
			assert.ok(comboFeasible(p.perfect, p.good, p.badMiss, p.maxCombo, total));
		}
		assert.ok(Math.abs(p.acc - accuracyOf(p.perfect, p.good, total)) < 1e-9);
	}
	return plans;
}

test("Spasmodic AT 999058: the real FC + 5 Good split is listed with its exact values", () => {
	// In game: 1671 notes, score 999058, accuracy shown as 99.90
	const { plans } = planScore(1671, 999_058);
	const mine = plans.find((p) => p.perfect === 1666 && p.good === 5);
	assert.ok(mine, "split missing");
	assert.equal(mine.badMiss, 0);
	assert.equal(mine.maxCombo, 1671);
	assert.equal(mine.exact.toFixed(2), "999057.45");
	assert.equal(mine.acc.toFixed(5), "99.89527");
	assert.equal(mine.acc.toFixed(2), "99.90");
	assert.equal(plans[0], mine);
	assert.ok(
		planScore(1671, 999_057).plans.some(
			(p) => p.perfect === 1666 && p.good === 5,
		),
	);
});

test("all perfect is the only way to 1,000,000", () => {
	const { plans } = planScore(1000, MAX_SCORE);
	assert.deepEqual(
		plans.map((p) => [p.perfect, p.good, p.badMiss, p.maxCombo]),
		[[1000, 0, 0, 1000]],
	);
	assert.equal(plans[0]?.acc, 100);
	assert.equal(plans[0]?.exact, MAX_SCORE);
	assert.equal(plans[0]?.delta, 0);
});

test("zero score means every note broken", () => {
	const { plans } = planScore(500, 0);
	assert.equal(plans.length, 1);
	assert.deepEqual(
		[plans[0]?.perfect, plans[0]?.good, plans[0]?.badMiss, plans[0]?.maxCombo],
		[0, 0, 500, 0],
	);
});

test("rejects out-of-range input", () => {
	assert.deepEqual(planScore(0, 1000), { plans: [] });
	assert.deepEqual(planScore(100, MAX_SCORE + 1), { plans: [] });
	assert.deepEqual(planScore(100, -1), { plans: [] });
	assert.deepEqual(planScore(100.5, 1000), { plans: [] });
});

test("plans are sorted by closeness, then fewest Goods", () => {
	const plans = checkPlans(1200, 987_654, "normal");
	assert.ok(plans.length > 0);
	for (let i = 1; i < plans.length; i++) {
		const a = plans[i - 1]!;
		const b = plans[i]!;
		const da = Math.abs(a.delta);
		const db = Math.abs(b.delta);
		assert.ok(da <= db + 1e-9, "closest first");
		if (Math.abs(da - db) < 1e-9) assert.ok(a.good <= b.good, "fewer goods");
	}
});

test("a combo of N with a broken note is impossible", () => {
	assert.equal(comboFeasible(999, 0, 1, 1000, 1000), false);
	assert.equal(comboFeasible(999, 0, 1, 999, 1000), true);
	assert.equal(comboFeasible(1000, 0, 0, 999, 1000), false);
	// 2 breaks split 998 hits into 3 runs → longest run ≥ 333
	assert.equal(comboFeasible(998, 0, 2, 332, 1000), false);
	assert.equal(comboFeasible(998, 0, 2, 333, 1000), true);
});

test("challenge mode ignores combo and only counts judgements", () => {
	const target = Math.round(exactScore(790, 8, 0, 800, "challenge"));
	const plans = checkPlans(800, target, "challenge");
	assert.ok(plans.some((p) => p.perfect === 790 && p.good === 8));
	for (const p of plans) assert.equal(p.maxCombo, p.perfect + p.good);
	assert.equal(target, 994_000);
});

test("matches an exhaustive enumeration for a small chart", () => {
	const total = 60;
	const splits: { p: number; g: number; c: number; exact: number }[] = [];
	for (let p = 0; p <= total; p++) {
		for (let g = 0; p + g <= total; g++) {
			for (let c = 0; c <= p + g; c++) {
				if (!comboFeasible(p, g, total - p - g, c, total)) continue;
				splits.push({ p, g, c, exact: exactScore(p, g, c, total) });
			}
		}
	}
	for (let s = 0; s <= MAX_SCORE; s += 991) {
		const expected = splits.filter((x) => hitsTarget(x.exact, s));
		const { plans } = planScore(total, s);
		assert.equal(plans.length, expected.length, `score ${s}`);
		for (const x of expected) {
			assert.ok(
				plans.some(
					(pl) => pl.perfect === x.p && pl.good === x.g && pl.maxCombo === x.c,
				),
				`score ${s} missing ${x.p}/${x.g}/c${x.c}`,
			);
		}
	}
});

test("every reachable score is found for a mid-size chart", () => {
	const total = 97;
	for (let seed = 0; seed < 60; seed++) {
		const perfect = (seed * 37) % (total + 1);
		const good = (seed * 11) % (total - perfect + 1);
		const badMiss = total - perfect - good;
		const hit = perfect + good;
		const maxCombo =
			badMiss === 0 ? total : Math.max(Math.ceil(hit / (badMiss + 1)), 0);
		const exact = exactScore(perfect, good, maxCombo, total);
		for (const target of [Math.floor(exact), Math.ceil(exact)]) {
			if (!hitsTarget(exact, target)) continue;
			const { plans } = planScore(total, target);
			assert.ok(
				plans.some(
					(p) =>
						p.perfect === perfect && p.good === good && p.maxCombo === maxCombo,
				),
				`missed ${perfect}/${good}/${badMiss} c${maxCombo} → ${target}`,
			);
		}
	}
});

test("unreachable targets report the nearest reachable scores", () => {
	// 1000 notes: FC with one Good is exactly 999685; nothing lies near 999999
	const res = planScore(1000, 999_999);
	assert.equal(res.plans.length, 0);
	assert.ok(res.nearest);
	assert.equal(res.nearest?.below, 999_685);
	assert.equal(res.nearest?.above, MAX_SCORE);
});

test("planAccuracy computes FC Good budget, break budget, and tradeoff rows", () => {
	// 1000 notes, target 99.50% -> floor((1 - 0.995) * 1000 / 0.35) = floor(14.2857) = 14 Goods (FC)
	// max Bad/Miss = floor(0.005 * 1000) = 5 breaks
	const res = planAccuracy(1000, 99.5);
	assert.ok(res);
	assert.equal(res.maxGoodsFc, 14);
	assert.equal(res.maxBadMiss, 5);
	assert.equal(res.truncated, false);
	assert.equal(res.rows.length, 6);
	assert.deepEqual(
		res.rows.map((r) => [r.badMiss, r.maxGood, r.perfect]),
		[
			[0, 14, 986],
			[1, 11, 988],
			[2, 8, 990],
			[3, 5, 992],
			[4, 2, 994],
			[5, 0, 995],
		],
	);
	for (const row of res.rows) {
		assert.ok(row.acc >= 99.5 - 1e-9);
		assert.equal(row.perfect + row.maxGood + row.badMiss, 1000);
		// Adding one more Good should drop below targetAcc
		if (row.perfect > 0) {
			assert.ok(
				accuracyOf(row.perfect - 1, row.maxGood + 1, 1000) < 99.5,
				`row ${row.badMiss} should be tight`,
			);
		}
	}
});

test("planAccuracy handles 100%, 0%, and invalid inputs", () => {
	const ap = planAccuracy(800, 100);
	assert.ok(ap);
	assert.equal(ap.maxGoodsFc, 0);
	assert.equal(ap.maxBadMiss, 0);
	assert.equal(ap.rows.length, 1);
	assert.equal(ap.rows[0]?.perfect, 800);
	assert.equal(ap.rows[0]?.challengeScore, MAX_SCORE);

	assert.equal(planAccuracy(0, 99), undefined);
	assert.equal(planAccuracy(1000, 100.1), undefined);
	assert.equal(planAccuracy(1000, -1), undefined);
	assert.equal(planAccuracy(1000, Number.NaN), undefined);
});
