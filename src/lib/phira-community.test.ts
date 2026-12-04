import assert from "node:assert/strict";
import test from "node:test";
import type { PhiraRecord, PhiraUser } from "./phira-account";
import {
	buildCommunityOfflineItems,
	type CommunityManualStore,
	type CommunitySnapshot,
	computeCommunityPool,
	filterCommunityFc30,
	filterCommunityX30,
	normalizeManualScore,
	parseCommunityRank,
	parseSuonasiOnlineId,
	pickBetterPhiraRecord,
	resolveCommunityEntries,
	type SuonasiCatalog,
	suonasiLegacyCoverStem,
	suonasiOfflineCoverKey,
	suonasiOfflineCoverPath,
} from "./phira-community";

const TEST_USER: PhiraUser = {
	id: 2110584,
	name: "Tester",
	avatar: null,
	badges: [],
	badgeNames: {},
	language: "zh-CN",
	bio: null,
	exp: 0,
	rks: 15,
	roles: 0,
	joined: "2025-01-01T00:00:00Z",
	lastLogin: "2026-01-01T00:00:00Z",
};

function makeRecord(
	overrides: Partial<PhiraRecord> & { id: number; chart: number },
): PhiraRecord {
	return {
		player: TEST_USER.id,
		score: 980_000,
		accuracy: 0.99,
		perfect: 990,
		good: 10,
		bad: 0,
		miss: 0,
		speed: 1,
		maxCombo: 1000,
		fullCombo: true,
		best: true,
		mods: 0,
		time: "2026-10-01T00:00:00Z",
		...overrides,
	};
}

test("parseSuonasiOnlineId distinguishes online Phira IDs from offline negative IDs", () => {
	assert.equal(parseSuonasiOnlineId("10437"), 10437);
	assert.equal(parseSuonasiOnlineId("1"), 1);
	assert.equal(parseSuonasiOnlineId("-1"), null);
	assert.equal(parseSuonasiOnlineId("-50"), null);
	assert.equal(parseSuonasiOnlineId("0"), null);
	assert.equal(parseSuonasiOnlineId("0123"), null);
	assert.equal(parseSuonasiOnlineId("abc"), null);
});

test("suonasiOfflineCoverPath normalizes bot and v3 cover paths and skips legacy paths", () => {
	assert.equal(
		suonasiOfflineCoverPath("/api/bot/v1/offline-charts/-50/cover"),
		"/api/bot/v1/offline-charts/-50/cover",
	);
	assert.equal(
		suonasiOfflineCoverPath("/api/v3/offline-charts/-50/cover"),
		"/api/bot/v1/offline-charts/-50/cover",
	);
	assert.equal(
		suonasiOfflineCoverPath("charts/SuddeИDeath/94169124.jpg"),
		null,
	);
	assert.equal(
		suonasiOfflineCoverPath("https://phira.5wyxi.com/files/abc"),
		null,
	);
	assert.equal(suonasiOfflineCoverPath(null), null);
});

test("normalizeManualScore validates score and accuracy bounds", () => {
	assert.deepEqual(
		normalizeManualScore({ score: 995000, accuracy: 99.54321 }),
		{
			score: 995000,
			accuracy: 99.5432,
		},
	);
	assert.deepEqual(normalizeManualScore({ score: 1_000_000, accuracy: 100 }), {
		score: 1_000_000,
		accuracy: 100,
	});
	assert.ok(
		"error" in normalizeManualScore({ score: 1_000_001, accuracy: 100 }),
	);
	assert.ok("error" in normalizeManualScore({ score: 995000.5, accuracy: 99 }));
	assert.ok("error" in normalizeManualScore({ score: -1, accuracy: 99 }));
	assert.ok(
		"error" in normalizeManualScore({ score: 995000, accuracy: 100.1 }),
	);
	assert.ok("error" in normalizeManualScore({ score: 995000, accuracy: -0.1 }));
});

test("parseCommunityRank handles noisy Suonasi badges cleanly", () => {
	assert.equal(parseCommunityRank("AT Lv.18"), "AT");
	assert.equal(parseCommunityRank("IN Lv.17\r\n"), "IN");
	assert.equal(parseCommunityRank("FATE Lv.18"), "SP");
	assert.equal(parseCommunityRank("", "HD Lv.12"), "HD");
	assert.equal(parseCommunityRank(""), "SP");
});

test("pickBetterPhiraRecord prefers higher accuracy, then score, then fullCombo", () => {
	const a = makeRecord({
		id: 1,
		chart: 100,
		accuracy: 0.995,
		score: 980_000,
		fullCombo: false,
	});
	const b = makeRecord({
		id: 2,
		chart: 100,
		accuracy: 0.996,
		score: 970_000,
		fullCombo: false,
	});
	const c = makeRecord({
		id: 3,
		chart: 100,
		accuracy: 0.996,
		score: 990_000,
		fullCombo: false,
	});
	const d = makeRecord({
		id: 4,
		chart: 100,
		accuracy: 0.996,
		score: 990_000,
		fullCombo: true,
	});
	assert.equal(pickBetterPhiraRecord(a, b).id, 2);
	assert.equal(pickBetterPhiraRecord(b, c).id, 3);
	assert.equal(pickBetterPhiraRecord(c, d).id, 4);
});

test("resolveCommunityEntries excludes non-Suonasi charts and applies manual override precedence", () => {
	const catalog: SuonasiCatalog = {
		revision: 10,
		version: "v1.10.1",
		total: 4,
		fetchedAt: "2026-12-05T00:00:00Z",
		charts: [
			{
				id: "1001",
				name: "Online A",
				difficulty: 18.0,
				badge: "AT Lv.18",
				coverUrl: null,
				onlineChartId: 1001,
				isOffline: false,
				updatedAt: "2026-12-05T00:00:00Z",
			},
			{
				id: "-1",
				name: "Offline Local Override",
				difficulty: 18.5,
				badge: "AT Lv.18",
				coverUrl: "charts/x.jpg",
				onlineChartId: null,
				isOffline: true,
				updatedAt: "2026-12-05T00:00:00Z",
			},
			{
				id: "-2",
				name: "Offline Suonasi Default",
				difficulty: 18.2,
				badge: "FATE Lv.18",
				coverUrl: "/api/bot/v1/offline-charts/-2/cover",
				onlineChartId: null,
				isOffline: true,
				updatedAt: "2026-12-05T00:00:00Z",
			},
			{
				id: "-3",
				name: "Offline Explicitly Cleared",
				difficulty: 18.1,
				badge: "AT Lv.18",
				coverUrl: null,
				onlineChartId: null,
				isOffline: true,
				updatedAt: "2026-12-05T00:00:00Z",
			},
		],
	};

	const snapshot: CommunitySnapshot = {
		user: TEST_USER,
		catalogRevision: 10,
		catalogVersion: "v1.10.1",
		onlineRecords: {
			"1001": makeRecord({
				id: 10,
				chart: 1001,
				score: 1_000_000,
				accuracy: 1.0,
			}),
			// Not in Suonasi catalog — MUST be ignored
			"9999": makeRecord({
				id: 11,
				chart: 9999,
				score: 1_000_000,
				accuracy: 1.0,
			}),
		},
		onlineCharts: {},
		suonasiManuals: {
			"-1": { score: 950_000, accuracy: 96 },
			"-2": { score: 990_000, accuracy: 99.5 },
			"-3": { score: 1_000_000, accuracy: 100 },
		},
		scannedCharts: 1,
		totalOnlineCharts: 1,
		syncedAt: "2026-12-05T00:00:00Z",
		rev: "abc",
	};

	const manualStore: CommunityManualStore = {
		phiraId: TEST_USER.id,
		scores: {
			"-1": {
				score: 1_000_000,
				accuracy: 100,
				updatedAt: "2026-12-05T00:00:00Z",
			},
			"-3": null,
		},
		updatedAt: "2026-12-05T00:00:00Z",
	};

	const entries = resolveCommunityEntries(catalog, snapshot, manualStore);
	assert.deepEqual(entries.map((e) => e.chart.id).sort(), ["-1", "-2", "1001"]);
	const off1 = entries.find((e) => e.chart.id === "-1")!;
	assert.equal(off1.score, 1_000_000);
	assert.equal(off1.rks, 18.5);
	const off2 = entries.find((e) => e.chart.id === "-2")!;
	assert.equal(off2.score, 990_000);
	assert.equal(off2.acc, 99.5);

	const offlineUi = buildCommunityOfflineItems(
		catalog,
		TEST_USER.id,
		manualStore,
		snapshot.suonasiManuals,
	);
	assert.equal(offlineUi.length, 3);
	assert.equal(offlineUi[0]?.id, "-1");
	assert.equal(offlineUi[0]?.hasCover, true);
	assert.equal(offlineUi[0]?.hasPack, false);
	assert.equal(offlineUi[0]?.source, "local");
	assert.equal(offlineUi[1]?.id, "-2");
	assert.equal(offlineUi[1]?.hasCover, true);
	assert.equal(offlineUi[1]?.hasPack, true);
	assert.equal(offlineUi[1]?.source, "suonasi");
	assert.equal(offlineUi[2]?.id, "-3");
	assert.equal(offlineUi[2]?.score, undefined);
});

test("suonasiLegacyCoverStem and suonasiOfflineCoverKey parse legacy IPA cover paths safely", () => {
	assert.equal(
		suonasiLegacyCoverStem("charts/SuddeИDeath/94169124.jpg"),
		"94169124",
	);
	assert.equal(
		suonasiLegacyCoverStem(
			"charts/Infinite Strife,(GPZT_0714)/Infinite%20Strife.jpg",
		),
		"infinite strife",
	);
	assert.equal(
		suonasiLegacyCoverStem("charts/3173265705512816.jpg"),
		"3173265705512816",
	);
	assert.equal(
		suonasiLegacyCoverStem("charts/Essence/15043585.PNG"),
		"15043585",
	);
	assert.equal(suonasiLegacyCoverStem("charts/../etc/passwd.png"), null);
	assert.equal(suonasiLegacyCoverStem("https://evil.example/a.png"), null);
	assert.equal(
		suonasiLegacyCoverStem("/api/bot/v1/offline-charts/-50/cover"),
		null,
	);
	assert.equal(
		suonasiOfflineCoverKey("charts/SuddeИDeath/94169124.jpg"),
		"legacy:94169124",
	);
	assert.equal(
		suonasiOfflineCoverKey("/api/v3/offline-charts/-50/cover"),
		"/api/bot/v1/offline-charts/-50/cover",
	);
});

test("computeCommunityPool matches Suonasi P3 + B27 / 30 with overlap and Phira FC30/X30 filters", () => {
	const charts: SuonasiCatalog["charts"] = [];
	const onlineRecords: Record<string, PhiraRecord> = {};

	// 30 online charts with difficulties 19.0 down to 16.1
	for (let i = 0; i < 30; i++) {
		const id = String(1000 + i);
		const diff = Number((19.0 - i * 0.1).toFixed(1));
		charts.push({
			id,
			name: `Chart ${i}`,
			difficulty: diff,
			badge: "AT Lv.18",
			coverUrl: null,
			onlineChartId: 1000 + i,
			isOffline: false,
			updatedAt: "2026-12-05T00:00:00Z",
		});
		if (i < 3) {
			// Top 3 APs -> count in both P1..P3 AND B1..B3
			onlineRecords[id] = makeRecord({
				id: 5000 + i,
				chart: 1000 + i,
				score: 1_000_000,
				accuracy: 1.0,
				good: 0,
				bad: 0,
				miss: 0,
				fullCombo: true,
			});
		} else if (i === 3) {
			// Exact 1-Good X30 + FC30
			onlineRecords[id] = makeRecord({
				id: 5000 + i,
				chart: 1000 + i,
				score: 999_500,
				accuracy: 0.9996,
				good: 1,
				bad: 0,
				miss: 0,
				fullCombo: true,
			});
		} else {
			// Non-FC play
			onlineRecords[id] = makeRecord({
				id: 5000 + i,
				chart: 1000 + i,
				score: 960_000,
				accuracy: 0.98,
				good: 5,
				bad: 1,
				miss: 1,
				fullCombo: false,
			});
		}
	}

	const catalog: SuonasiCatalog = {
		revision: 1,
		version: "v1.0.0",
		total: charts.length,
		charts,
		fetchedAt: "2026-12-05T00:00:00Z",
	};
	const snapshot: CommunitySnapshot = {
		user: TEST_USER,
		catalogRevision: 1,
		catalogVersion: "v1.0.0",
		onlineRecords,
		onlineCharts: {},
		suonasiManuals: {},
		scannedCharts: 30,
		totalOnlineCharts: 30,
		syncedAt: "2026-12-05T00:00:00Z",
		rev: "rev1",
	};

	const entries = resolveCommunityEntries(catalog, snapshot, null);
	const pool = computeCommunityPool(entries);

	// Expected RKS = (P1+P2+P3 + sum(B1..B27)) / 30
	const expectedP3 = 19.0 + 18.9 + 18.8;
	const expectedB27 = pool.entries
		.slice(0, 27)
		.reduce((sum, e) => sum + e.rks, 0);
	assert.ok(Math.abs(pool.rks - (expectedP3 + expectedB27) / 30) < 1e-12);
	assert.equal(pool.phi.filter(Boolean).length, 3);
	assert.equal(pool.best.length, 27);

	const fc30 = filterCommunityFc30(entries);
	assert.equal(fc30.length, 1);
	assert.equal(fc30[0]?.chart.id, "1003");

	const x30 = filterCommunityX30(entries);
	assert.equal(x30.length, 1);
	assert.equal(x30[0]?.chart.id, "1003");
});
