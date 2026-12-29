import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import type { PhiraRecord } from "@/lib/phira-account";
import type {
	CommunityManualStore,
	CommunitySnapshot,
	SuonasiCatalog,
} from "@/lib/phira-community";
import { Catalog } from "./catalog";
import { fCompute } from "./fcompute";
import { getInfo } from "./get-info";
import type { UserNotes } from "./notes";
import { buildPhiraCommunityB19Card } from "./phira-community-cards";
import type { PhiRuntime } from "./runtime";
import { buildView as buildPortraitView } from "./variants/b19-portrait";
import { prepareTable } from "./variants/b19-table";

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

function makeFixture(): {
	suonasi: SuonasiCatalog;
	snapshot: CommunitySnapshot;
	manual: CommunityManualStore;
} {
	const charts: SuonasiCatalog["charts"] = [];
	const onlineRecords: Record<string, PhiraRecord> = {};

	for (let i = 1; i <= 30; i++) {
		const id = String(1000 + i);
		const diff = Number((18.5 - i * 0.05).toFixed(2));
		charts.push({
			id,
			name: `Community Chart ${i}`,
			difficulty: diff,
			badge: i <= 10 ? "AT Lv.18" : i <= 20 ? "IN Lv.17" : "FATE Lv.17",
			coverUrl: null,
			onlineChartId: 1000 + i,
			isOffline: false,
			updatedAt: "2026-12-05T00:00:00Z",
		});
		const isAp = i <= 3;
		const isX30 = i === 4;
		const isFc = i >= 4 && i <= 8;
		onlineRecords[id] = {
			id: 5000 + i,
			player: 44,
			chart: 1000 + i,
			score: isAp ? 1_000_000 : isX30 ? 999_400 : isFc ? 992_000 : 960_000,
			accuracy: isAp ? 1 : isX30 ? 0.9995 : isFc ? 0.994 : 0.975,
			perfect: 1000,
			good: isAp ? 0 : isX30 ? 1 : isFc ? 6 : 15,
			bad: isAp || isFc ? 0 : 2,
			miss: isAp || isFc ? 0 : 3,
			speed: 1,
			maxCombo: 1000,
			fullCombo: isAp || isFc,
			best: true,
			mods: 0,
			time: "2026-12-05T00:00:00Z",
		};
	}

	charts.push({
		id: "-1",
		name: "SuddeИDeath",
		difficulty: 18.8,
		badge: "AT Lv.18",
		coverUrl: "charts/SuddeИDeath/94169124.jpg",
		onlineChartId: null,
		isOffline: true,
		updatedAt: "2026-12-05T00:00:00Z",
	});

	onlineRecords["999999"] = {
		id: 999999,
		player: 44,
		chart: 999999,
		score: 1_000_000,
		accuracy: 1,
		perfect: 1000,
		good: 0,
		bad: 0,
		miss: 0,
		speed: 1,
		maxCombo: 1000,
		fullCombo: true,
		best: true,
		mods: 0,
		time: "2026-12-05T00:00:00Z",
	};

	const suonasi: SuonasiCatalog = {
		revision: 116,
		version: "v1.10.1",
		total: charts.length,
		charts,
		fetchedAt: "2026-12-05T00:00:00Z",
	};
	const snapshot: CommunitySnapshot = {
		user: {
			id: 44,
			name: "CommunityPlayer",
			avatar: null,
			badges: [],
			badgeNames: {},
			language: "zh-CN",
			bio: null,
			exp: 0,
			rks: 15,
			roles: 0,
			joined: "2025-01-01T00:00:00Z",
			lastLogin: "2026-12-05T00:00:00Z",
		},
		catalogRevision: 116,
		catalogVersion: "v1.10.1",
		onlineRecords,
		onlineCharts: {},
		suonasiManuals: {},
		scannedCharts: 30,
		totalOnlineCharts: 30,
		syncedAt: "2026-12-05T00:00:00Z",
		rev: "abc123",
	};
	const manual: CommunityManualStore = {
		phiraId: 44,
		scores: {
			"-1": {
				score: 1_000_000,
				accuracy: 100,
				updatedAt: "2026-12-05T00:00:00Z",
			},
		},
		updatedAt: "2026-12-05T00:00:00Z",
	};
	return { suonasi, snapshot, manual };
}

test("buildPhiraCommunityB19Card builds P3+B27 b30, fc30, ap30, x30 strictly from Suonasi pool", async () => {
	const { suonasi, snapshot, manual } = makeFixture();
	const b30 = await buildPhiraCommunityB19Card(
		TEST_RT,
		suonasi,
		snapshot,
		TEST_CATALOG,
		{
			nnum: 33,
			mode: "b30",
			locale: "zh",
			notes: TEST_NOTES,
			manualStore: manual,
		},
	);

	assert.equal(b30.phira, true);
	assert.ok(Array.isArray(b30.phi));
	assert.equal(b30.phi.length, 3);
	assert.equal(b30.phi[0]?.id, "suonasi:-1");
	assert.equal(b30.phi[0]?.difficulty, 18.8);
	assert.ok(!b30.b19_list.some((r) => r.id.includes("999999")));
	assert.ok(b30.chips.includes("Suonasi v1.10.1"));
	assert.ok(b30.b30Analysis?.histogram);

	const table = prepareTable(b30, { kind: "b30", locale: "zh" });
	assert.ok(table.items.length > 0);
	assert.ok(
		table.items.some(
			(it) => it.type === "row" && it.rankPre === "P" && it.rankNum === "1",
		),
	);
	assert.ok(
		table.items.some(
			(it) => it.type === "row" && it.rankPre === "#" && it.rankNum === "1",
		),
	);
	const { pv } = buildPortraitView(b30, {
		kind: "b30",
		locale: "zh",
		catalog: TEST_CATALOG,
	});
	assert.ok(
		pv.rows.some((r) => r.type === "chart" && r.label === "P1" && r.gold),
	);
	assert.ok(
		pv.rows.some((r) => r.type === "chart" && r.label === "#1" && !r.gold),
	);

	const fc30 = await buildPhiraCommunityB19Card(
		TEST_RT,
		suonasi,
		snapshot,
		TEST_CATALOG,
		{
			nnum: 33,
			mode: "fc30",
			locale: "en",
			notes: TEST_NOTES,
			manualStore: manual,
		},
	);
	assert.equal(fc30.phi, undefined);
	assert.equal(fc30.b19_list.length, 5);

	const ap30 = await buildPhiraCommunityB19Card(
		TEST_RT,
		suonasi,
		snapshot,
		TEST_CATALOG,
		{
			nnum: 33,
			mode: "ap30",
			locale: "en",
			notes: TEST_NOTES,
			manualStore: manual,
		},
	);
	assert.equal(ap30.phi, undefined);
	assert.equal(ap30.spInfo[0], "AP30");
	assert.ok(ap30.b19_list.every((r) => r.score >= 1_000_000));
	assert.deepEqual(
		ap30.b19_list.slice(0, 3).map((r) => r.id),
		b30.phi.map((r) => r?.id),
	);

	const x30 = await buildPhiraCommunityB19Card(
		TEST_RT,
		suonasi,
		snapshot,
		TEST_CATALOG,
		{
			nnum: 33,
			mode: "x30",
			locale: "en",
			notes: TEST_NOTES,
			manualStore: manual,
		},
	);
	assert.equal(x30.phi, undefined);
	assert.equal(x30.b19_list.length, 1);
	assert.equal(x30.b19_list[0]?.id, "suonasi:1004");
});

test("buildPhiraCommunityB19Card backfills missing onlineCharts and marks partial when metadata fetch fails", async () => {
	const { suonasi, snapshot } = makeFixture();
	const fetchedBatches: number[][] = [];
	const backfilledIds: number[] = [];

	const card = await buildPhiraCommunityB19Card(
		TEST_RT,
		suonasi,
		snapshot,
		TEST_CATALOG,
		{
			nnum: 33,
			mode: "x30",
			locale: "en",
			notes: TEST_NOTES,
			fetchMissingCharts: async (ids) => {
				fetchedBatches.push(ids);
				return {
					charts: ids.map((id) => ({
						id,
						name: `Backfilled ${id}`,
						level: "AT Lv.17",
						difficulty: 17.5,
						charter: "C",
						composer: "M",
						illustrator: "I",
						description: null,
						ranked: false,
						reviewed: true,
						stable: false,
						stableRequest: false,
						illustration: "",
						preview: "",
						file: "",
						uploader: 1,
						tags: [],
						rating: null,
						ratingCount: null,
						created: "",
						updated: "",
						chartUpdated: "",
					})),
					failedChunks: 1,
				};
			},
			onBackfillCharts: (charts) => {
				for (const c of charts) backfilledIds.push(c.id);
			},
		},
	);

	assert.deepEqual(fetchedBatches, [[1004]]);
	assert.deepEqual(backfilledIds, [1004]);
	assert.equal(card.renderPartial, true);
});
