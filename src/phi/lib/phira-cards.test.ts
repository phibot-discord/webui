import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import type {
	PhiraChart,
	PhiraRecord,
	PhiraSnapshot,
} from "@/lib/phira-account";
import type { PhiraHistory } from "@/server/phira-bound";
import { Catalog } from "./catalog";
import { fCompute } from "./fcompute";
import { getInfo } from "./get-info";
import type { UserNotes } from "./notes";
import {
	buildPhiraB19Card,
	buildPhiraInfoCard,
	buildPhiraUpdateCard,
} from "./phira-cards";
import type { PhiRuntime } from "./runtime";
import { buildView as buildPortraitView } from "./variants/b19-portrait";
import { prepareTable } from "./variants/b19-table";
import { infoView } from "./variants/info-common";
import { buildTimeline } from "./variants/update-timeline";

const TEST_RT = { fCompute, getInfo } as unknown as PhiRuntime;
const TEST_CATALOG = new Catalog(join(process.cwd(), "phi-assets"));

const TEST_NOTES: UserNotes = {
	sign_in: "Wed Apr 03 2024 23:03:52 GMT+0800",
	sign_history: [],
	task_time: "Wed Apr 03 2024 23:03:52 GMT+0800",
	task: [],
	theme: "default",
	noticeCode: 0,
	b30AvgKind: "none",
	b30AvgColor: "blue",
	allowApiUsage: false,
	showB30Analysis: true,
	showTagAnalysis: false,
	showRecordStats: true,
};

function makeFixture(): { snapshot: PhiraSnapshot; history: PhiraHistory } {
	const charts: Record<string, PhiraChart> = {};
	const records: Record<string, PhiraRecord> = {};
	const best = [];
	const recent = [];
	const recentIds: number[] = [];

	// 20 Best pool charts (including SP, AT, IN)
	for (let i = 1; i <= 20; i++) {
		const chartId = 1000 + i;
		const recId = 2000 + i;
		const diff = Number((16.0 - i * 0.05).toFixed(2));
		const level = i === 1 ? "SP Lv.?" : i <= 5 ? "AT Lv.16" : "IN Lv.15";
		charts[String(chartId)] = {
			id: chartId,
			name: `Best Song ${i}`,
			level,
			difficulty: diff,
			charter: `Charter ${i}`,
			composer: `Composer ${i}`,
			illustrator: "Ill",
			description: null,
			ranked: true,
			reviewed: true,
			stable: true,
			stableRequest: false,
			illustration: "",
			preview: "",
			file: "",
			uploader: 1,
			tags: ["Tech"],
			rating: 4.9,
			ratingCount: 20,
			created: "2025-01-01T00:00:00Z",
			updated: "2025-01-01T00:00:00Z",
			chartUpdated: "2025-01-01T00:00:00Z",
		};
		const isAp = i <= 3;
		const isOneGood = i === 4 || i === 5;
		const isFc = i <= 10;
		const acc = isAp ? 1 : isOneGood ? 0.9985 : isFc ? 0.992 : 0.981;
		const score = isAp
			? 1_000_000
			: isOneGood
				? 998_500
				: isFc
					? 992_000
					: 975_000;
		records[String(recId)] = {
			id: recId,
			player: 44,
			chart: chartId,
			score,
			accuracy: acc,
			perfect: 500,
			good: isOneGood ? 1 : isAp ? 0 : 4,
			bad: 0,
			miss: isFc ? 0 : 2,
			speed: 1,
			maxCombo: 500,
			fullCombo: isFc,
			best: true,
			mods: 0,
			time: `2026-04-0${Math.min(9, (i % 9) + 1)}T10:00:00Z`,
		};
		best.push({
			record: recId,
			chart: chartId,
			rks: Number(
				(diff * (acc >= 1 ? 1 : ((acc * 100 - 55) / 45) ** 2)).toFixed(4),
			),
		});
		recentIds.push(recId);
	}

	// 10 Recent pool entries
	for (let i = 1; i <= 10; i++) {
		const chartId = 1000 + i;
		const recId = 2000 + i;
		recent.push({
			record: recId,
			chart: chartId,
			rks: best[i - 1]!.rks,
		});
	}

	// Extra non-pool high-difficulty chart for ct30 and overflow
	charts["1099"] = {
		id: 1099,
		name: "Cross Target 16.8",
		level: "AT Lv.16",
		difficulty: 16.8,
		charter: "Boss",
		composer: "Boss",
		illustrator: "Ill",
		description: null,
		ranked: true,
		reviewed: true,
		stable: true,
		stableRequest: false,
		illustration: "",
		preview: "",
		file: "",
		uploader: 1,
		tags: [],
		rating: 4.7,
		ratingCount: 12,
		created: "2025-01-01T00:00:00Z",
		updated: "2025-01-01T00:00:00Z",
		chartUpdated: "2025-01-01T00:00:00Z",
	};
	records["2099"] = {
		id: 2099,
		player: 44,
		chart: 1099,
		score: 940_000,
		accuracy: 0.945,
		perfect: 450,
		good: 10,
		bad: 2,
		miss: 5,
		speed: 1,
		maxCombo: 200,
		fullCombo: false,
		best: true,
		mods: 0,
		time: "2026-04-02T12:00:00Z",
	};
	recentIds.unshift(2099);

	const rks =
		(best.reduce((s, e) => s + e.rks, 0) +
			recent.reduce((s, e) => s + e.rks, 0)) /
		30;

	const snapshot: PhiraSnapshot = {
		user: {
			id: 44,
			name: "PhiraPlayer",
			avatar: null,
			badges: ["dev"],
			badgeNames: { dev: "Developer" },
			language: "en",
			bio: "Phira bio",
			exp: 2500,
			rks,
			roles: 0,
			joined: "2024-01-01T00:00:00Z",
			lastLogin: "2026-04-02T12:00:00Z",
		},
		pool: { rks, best, recent },
		records,
		charts,
		recentIds,
		syncedAt: "2026-04-02T12:00:00Z",
		rev: "fixture-rev",
	};

	const history: PhiraHistory = {
		phiraId: 44,
		rks: [
			{ date: "2026-03-20T12:00:00Z", value: rks - 0.15 },
			{ date: "2026-04-02T12:00:00Z", value: rks },
		],
		snaps: [
			{
				t: Date.parse("2026-03-20T12:00:00Z"),
				rks: rks - 0.15,
				best: best.slice(0, 19).map((e) => ({
					chart: e.chart,
					name: charts[String(e.chart)]!.name,
					rank: "IN",
					difficulty: charts[String(e.chart)]!.difficulty,
					illustration: "",
				})),
				recent: [],
			},
			{
				t: Date.parse("2026-04-02T12:00:00Z"),
				rks,
				best: best.map((e) => ({
					chart: e.chart,
					name: charts[String(e.chart)]!.name,
					rank: "IN",
					difficulty: charts[String(e.chart)]!.difficulty,
					illustration: "",
				})),
				recent: [],
			},
		],
		updates: [
			{
				recordId: 2001,
				chartId: 1001,
				song: "Best Song 1",
				rank: "SP",
				difficulty: 15.95,
				illustration: "",
				score: 1_000_000,
				acc: 100,
				fc: true,
				rks: 15.95,
				time: "2026-04-02T10:00:00Z",
				prevScore: 990_000,
				prevAcc: 99.1,
				prevRks: 15.3,
				prevTime: "2026-03-20T10:00:00Z",
			},
		],
	};

	return { snapshot, history };
}

test("buildPhiraB19Card builds B20+R10 pool, filters, x30, fc30, ct30, and table/portrait views", async () => {
	const { snapshot } = makeFixture();

	// Main B30 (B20 + R10 + overflow)
	const b30 = await buildPhiraB19Card(TEST_RT, snapshot, TEST_CATALOG, {
		mode: "b30",
		nnum: 33,
		locale: "en",
		notes: TEST_NOTES,
	});
	assert.equal(b30.phira, true);
	assert.equal(b30.poolMode, "phira");
	assert.equal(b30.b19_list.filter((r) => r.poolKind === "best").length, 20);
	assert.equal(b30.b19_list.filter((r) => r.poolKind === "recent").length, 10);
	assert.equal(b30.b19_list[0]?.slotLabel, "B1");
	assert.equal(b30.b19_list[0]?.rank, "SP");
	assert.equal(b30.b19_list[20]?.slotLabel, "R1");
	assert.equal(b30.b19_list[20]?.isPoolGold, true);
	assert.equal(b30.b30Analysis?.histogramBestLabel, "B1-B20");
	assert.equal(b30.b30Analysis?.histogramPhiLabel, "R1-R10");

	// Table and Portrait views recognize Phira poolMode
	const tableView = prepareTable(b30, { kind: "b30", locale: "en" });
	assert.ok(
		tableView.items.some(
			(it) => it.type === "row" && it.rankPre === "B" && it.rankNum === "1",
		),
	);
	assert.ok(
		tableView.items.some(
			(it) =>
				it.type === "row" &&
				it.rankPre === "R" &&
				it.rankNum === "1" &&
				it.cls.includes("is-phi"),
		),
	);

	const { pv } = buildPortraitView(b30, {
		kind: "b30",
		locale: "en",
		catalog: TEST_CATALOG,
	});
	assert.equal(
		pv.rows.some((r) => r.type === "chart" && r.label === "B1" && !r.gold),
		true,
	);
	assert.equal(
		pv.rows.some((r) => r.type === "chart" && r.label === "R1" && r.gold),
		true,
	);

	// AP filter
	const apOnly = await buildPhiraB19Card(TEST_RT, snapshot, TEST_CATALOG, {
		mode: "b30",
		accMin: 100,
		locale: "en",
		notes: TEST_NOTES,
	});
	assert.equal(apOnly.b19_list.length, 3);
	assert.ok(apOnly.b19_list.every((r) => r.score >= 1_000_000));

	// X30 (exact 1 good, 0 bad, 0 miss)
	const x30 = await buildPhiraB19Card(TEST_RT, snapshot, TEST_CATALOG, {
		mode: "x30",
		locale: "en",
		notes: TEST_NOTES,
	});
	assert.equal(x30.b19_list.length, 2);

	// FC30 (fullCombo && score < 1_000_000)
	const fc30 = await buildPhiraB19Card(TEST_RT, snapshot, TEST_CATALOG, {
		mode: "fc30",
		locale: "en",
		notes: TEST_NOTES,
	});
	assert.equal(fc30.b19_list.length, 7);
	assert.ok(fc30.b19_list.every((r) => r.Rating === "FC"));

	// CT30 (difficulty > rks && not in Best 20)
	const ct30 = await buildPhiraB19Card(TEST_RT, snapshot, TEST_CATALOG, {
		mode: "ct30",
		locale: "en",
		notes: TEST_NOTES,
	});
	assert.equal(ct30.b19_list.length, 1);
	assert.equal(ct30.b19_list[0]?.id, "phira:1099");
});

test("buildPhiraInfoCard and buildPhiraUpdateCard produce clean Phira-specific views", async () => {
	const { snapshot, history } = makeFixture();

	const infoData = await buildPhiraInfoCard(
		TEST_RT,
		snapshot,
		history,
		TEST_CATALOG,
		{ locale: "en", notes: TEST_NOTES },
	);
	assert.equal(infoData.phira, true);
	const view = infoView(infoData, "en", {
		nameW: 380,
		nameMax: 44,
		nameMin: 22,
		introW: 1064,
		introMaxLines: 4,
		introMax: 22,
		introMin: 16,
		rks: { w: 1064, h: 170 },
		data: { w: 496, h: 170 },
		acc: { w: 1064, h: 170 },
	});
	// Phira info hides Phigros-only Data trend
	assert.equal(view.singleTrend, true);
	assert.equal(view.trends.length, 1);
	assert.ok(view.charts.rks);
	assert.ok(view.charts.acc);

	const updateData = await buildPhiraUpdateCard(
		TEST_RT,
		snapshot,
		history,
		TEST_CATALOG,
		{ locale: "en", notes: TEST_NOTES },
	);
	assert.equal(updateData.phira, true);
	const tl = buildTimeline(updateData, "en", () => undefined);
	assert.equal(tl.days.length, 1);
	assert.equal(tl.days[0]?.entries[0]?.rankCls, "tl-r-sp");
	assert.equal(tl.days[0]?.entries[0]?.grade, "phi");
});
