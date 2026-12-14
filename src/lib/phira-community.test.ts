import assert from "node:assert/strict";
import test from "node:test";
import type { PhiraRecord, PhiraUser } from "./phira-account";
import {
	buildCommunityManualItems,
	type CommunityManualStore,
	type CommunitySnapshot,
	computeCommunityPool,
	filterCommunityFc30,
	filterCommunityX30,
	normalizeManualScore,
	parseCommunityRank,
	parseSuonasiOnlineId,
	pickBetterPhiraRecord,
	pruneCommunityScores,
	resolveCommunityEntries,
	type SuonasiCatalog,
	suonasiLegacyCoverStem,
	suonasiOfflineCoverKey,
	suonasiOfflineCoverPath,
	usesHandEnteredScores,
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

	assert.equal(usesHandEnteredScores(entries), true);

	const ui = buildCommunityManualItems(
		catalog,
		TEST_USER.id,
		manualStore,
		snapshot,
	);
	assert.deepEqual(
		ui.map((i) => i.id),
		["-1", "-2", "-3", "1001"],
	);
	assert.equal(ui[0]?.hasCover, true);
	assert.equal(ui[0]?.hasPack, false);
	assert.deepEqual(ui[0]?.edit, { score: 1_000_000, accuracy: 100 });
	assert.equal(ui[0]?.synced?.from, "suonasi");
	assert.equal(ui[1]?.hasPack, true);
	assert.equal(ui[1]?.edit, undefined);
	assert.deepEqual(ui[1]?.synced, {
		score: 990_000,
		accuracy: 99.5,
		from: "suonasi",
	});
	assert.equal(ui[2]?.hidden, true);
	assert.equal(ui[3]?.online, true);
	assert.equal(ui[3]?.hasCover, false);
	assert.equal(ui[3]?.synced?.from, "phira");
	assert.equal(ui[3]?.synced?.accuracy, 100);
});

test("hand entries count only while they beat the synced score", () => {
	const catalog: SuonasiCatalog = {
		revision: 1,
		version: "v1",
		total: 3,
		fetchedAt: "2026-12-05T00:00:00Z",
		charts: [
			{
				id: "2001",
				name: "Online Raised",
				difficulty: 17,
				badge: "IN Lv.17",
				coverUrl: null,
				onlineChartId: 2001,
				isOffline: false,
				updatedAt: "2026-12-05T00:00:00Z",
			},
			{
				id: "2002",
				name: "Online Lower",
				difficulty: 16,
				badge: "IN Lv.16",
				coverUrl: null,
				onlineChartId: 2002,
				isOffline: false,
				updatedAt: "2026-12-05T00:00:00Z",
			},
			{
				id: "-9",
				name: "Offline Lower",
				difficulty: 15,
				badge: "AT Lv.15",
				coverUrl: null,
				onlineChartId: null,
				isOffline: true,
				updatedAt: "2026-12-05T00:00:00Z",
			},
		],
	};
	const snapshot: CommunitySnapshot = {
		user: TEST_USER,
		catalogRevision: 1,
		catalogVersion: "v1",
		onlineRecords: {
			"2001": makeRecord({
				id: 1,
				chart: 2001,
				accuracy: 0.97,
				score: 950_000,
			}),
			"2002": makeRecord({
				id: 2,
				chart: 2002,
				accuracy: 0.995,
				score: 990_000,
			}),
		},
		onlineCharts: {},
		suonasiManuals: { "-9": { score: 990_000, accuracy: 99 } },
		scannedCharts: 2,
		totalOnlineCharts: 2,
		syncedAt: "2026-12-05T00:00:00Z",
		rev: "r",
	};
	const at = "2026-12-05T00:00:00Z";
	const manualStore: CommunityManualStore = {
		phiraId: TEST_USER.id,
		scores: {
			"2001": { score: 990_000, accuracy: 99.2, updatedAt: at },
			"2002": { score: 980_000, accuracy: 98, updatedAt: at },
			"-9": { score: 980_000, accuracy: 98, updatedAt: at },
		},
		updatedAt: at,
	};

	const entries = resolveCommunityEntries(catalog, snapshot, manualStore);
	const byId = new Map(entries.map((e) => [e.chart.id, e]));
	assert.equal(byId.get("2001")?.source, "manual");
	assert.equal(byId.get("2001")?.acc, 99.2);
	assert.equal(byId.get("2002")?.source, "phira");
	assert.ok(Math.abs((byId.get("2002")?.acc ?? 0) - 99.5) < 1e-9);
	assert.equal(byId.get("-9")?.acc, 99);
	assert.equal(
		filterCommunityX30(entries).some((e) => e.chart.id === "2001"),
		false,
	);

	const plain = resolveCommunityEntries(
		{ ...catalog, charts: catalog.charts.slice(0, 2) },
		snapshot,
		null,
	);
	assert.equal(usesHandEnteredScores(plain), false);

	const pruned = pruneCommunityScores(catalog, snapshot, {
		...manualStore.scores,
		"2002-gone": { score: 1, accuracy: 1, updatedAt: at },
		"2001": manualStore.scores["2001"] ?? null,
	});
	assert.deepEqual(pruned.removed.sort(), ["-9", "2002"]);
	assert.deepEqual(Object.keys(pruned.scores).sort(), ["2001", "2002-gone"]);

	const legacy = pruneCommunityScores(catalog, snapshot, {
		"-9": null,
		"2001": null,
	});
	assert.deepEqual(Object.keys(legacy.scores), ["-9"]);
	assert.deepEqual(legacy.removed, ["2001"]);

	const unsynced = pruneCommunityScores(catalog, null, manualStore.scores);
	assert.deepEqual(unsynced.removed, []);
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
