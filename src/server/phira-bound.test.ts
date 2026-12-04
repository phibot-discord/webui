import assert from "node:assert/strict";
import test from "node:test";
import type {
	PhiraChart,
	PhiraRecord,
	PhiraSnapshot,
} from "@/lib/phira-account";
import { signCardEpoch } from "./bound";
import {
	mergePhiraHistory,
	phiraEpochSubject,
	resolvePhiraCardEpoch,
	signPhiraCardEpoch,
	summaryFromPhiraSnapshot,
} from "./phira-bound";

function makeChart(
	id: number,
	name: string,
	level = "IN Lv.15",
	diff = 15.2,
): PhiraChart {
	return {
		id,
		name,
		level,
		difficulty: diff,
		charter: "Charter",
		composer: "Composer",
		illustrator: "Ill",
		description: null,
		ranked: true,
		reviewed: true,
		stable: true,
		stableRequest: false,
		illustration: `https://files.phira.cn/ill-${id}`,
		preview: "",
		file: "",
		uploader: 1,
		tags: [],
		rating: 4.5,
		ratingCount: 5,
		created: "2025-01-01T00:00:00Z",
		updated: "2025-01-01T00:00:00Z",
		chartUpdated: "2025-01-01T00:00:00Z",
	};
}

function makeRecord(
	id: number,
	chart: number,
	score: number,
	accuracy: number,
	time: string,
	fullCombo = false,
): PhiraRecord {
	return {
		id,
		player: 44,
		chart,
		score,
		accuracy,
		perfect: 500,
		good: fullCombo ? 0 : 1,
		bad: 0,
		miss: fullCombo ? 0 : 1,
		speed: 1,
		maxCombo: 500,
		fullCombo,
		best: true,
		mods: 0,
		time,
	};
}

function makeSnapshot(args: {
	rks: number;
	syncedAt: string;
	records: PhiraRecord[];
	bestChartIds: number[];
	recentChartIds: number[];
}): PhiraSnapshot {
	const recMap: Record<string, PhiraRecord> = {};
	const chartMap: Record<string, PhiraChart> = {};
	for (const r of args.records) {
		recMap[String(r.id)] = r;
		chartMap[String(r.chart)] = makeChart(r.chart, `Chart ${r.chart}`);
	}
	return {
		user: {
			id: 44,
			name: "Player44",
			avatar: "https://files.phira.cn/av44",
			badges: [],
			badgeNames: {},
			language: "en",
			bio: null,
			exp: 0,
			rks: args.rks,
			roles: 0,
			joined: "2024-01-01T00:00:00Z",
			lastLogin: args.syncedAt,
		},
		pool: {
			rks: args.rks,
			best: args.bestChartIds.map((c) => {
				const rec = args.records.find((r) => r.chart === c)!;
				return { record: rec.id, chart: c, rks: args.rks };
			}),
			recent: args.recentChartIds.map((c) => {
				const rec = args.records.find((r) => r.chart === c)!;
				return { record: rec.id, chart: c, rks: args.rks };
			}),
		},
		records: recMap,
		charts: chartMap,
		recentIds: args.records.map((r) => r.id),
		syncedAt: args.syncedAt,
		rev: `rev-${args.syncedAt}`,
	};
}

test("mergePhiraHistory seeds initial bind updates and diffs subsequent refreshes", () => {
	const r1 = makeRecord(10, 100, 980_000, 0.98, "2026-03-01T10:00:00Z", false);
	const r2 = makeRecord(11, 200, 995_000, 0.995, "2026-03-01T11:00:00Z", true);
	const snap1 = makeSnapshot({
		rks: 15.1,
		syncedAt: "2026-03-01T12:00:00Z",
		records: [r2, r1],
		bestChartIds: [100],
		recentChartIds: [200],
	});

	const h1 = mergePhiraHistory(null, null, snap1, [r2, r1]);
	assert.equal(h1.phiraId, 44);
	assert.equal(h1.rks.length, 1);
	assert.equal(h1.snaps.length, 1);
	assert.equal(h1.updates.length, 2);
	assert.equal(h1.updates[0]?.recordId, 11);

	// Second sync with an improved score on chart 100
	const r3 = makeRecord(12, 100, 998_000, 0.998, "2026-03-02T10:00:00Z", true);
	const snap2 = makeSnapshot({
		rks: 15.25,
		syncedAt: "2026-03-02T12:00:00Z",
		records: [r3, r2, r1],
		bestChartIds: [100, 200],
		recentChartIds: [100],
	});

	const h2 = mergePhiraHistory(h1, snap1, snap2, [r3, r2, r1]);
	assert.equal(h2.rks.length, 2);
	assert.equal(h2.snaps.length, 2);
	const improved = h2.updates.find((u) => u.recordId === 12);
	assert.ok(improved);
	assert.equal(improved.prevScore, 980_000);
	assert.equal(improved.prevAcc, 98);
});

test("summaryFromPhiraSnapshot and Phira epoch signing stay isolated by user", () => {
	const r1 = makeRecord(10, 100, 990_000, 0.99, "2026-03-01T10:00:00Z", true);
	const snap = makeSnapshot({
		rks: 15.4,
		syncedAt: "2026-03-01T12:00:00Z",
		records: [r1],
		bestChartIds: [100],
		recentChartIds: [],
	});
	const summary = summaryFromPhiraSnapshot(snap);
	assert.deepEqual(summary, {
		id: 44,
		name: "Player44",
		rks: 15.4,
		avatar: "https://files.phira.cn/av44",
		lastSynced: "2026-03-01T12:00:00Z",
	});

	assert.equal(phiraEpochSubject("u1"), "phira:u1");
	const prevSecret = process.env.AUTH_SECRET;
	process.env.AUTH_SECRET = "test-secret-for-phira-epoch";
	try {
		const signed = signPhiraCardEpoch("u1", "1700000000001");
		assert.equal(
			resolvePhiraCardEpoch(signed, "1700000000000", "u1"),
			"1700000000001",
		);
		// Signed token for u1 cannot override u2's stored epoch
		assert.equal(
			resolvePhiraCardEpoch(signed, "1700000000000", "u2"),
			"1700000000000",
		);
		// Signed Phigros token for u1 cannot override Phira epoch for u1
		const phigrosSigned = signCardEpoch("u1", "1700000000002");
		assert.equal(
			resolvePhiraCardEpoch(phigrosSigned, "1700000000000", "u1"),
			"1700000000000",
		);
	} finally {
		if (prevSecret === undefined) delete process.env.AUTH_SECRET;
		else process.env.AUTH_SECRET = prevSecret;
	}
});
