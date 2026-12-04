import assert from "node:assert/strict";
import test from "node:test";
import {
	type PhiraChart,
	type PhiraRecord,
	type PhiraSnapshot,
	type PhiraUser,
	parsePhiraChartInput,
	parsePhiraRank,
	parsePhiraUserInput,
	phiraAccPercent,
	phiraBadgeLabels,
	phiraBestRecordsByChart,
	phiraChartOptionsFromSnapshot,
	phiraChartUrl,
	phiraProfileUrl,
	phiraRating,
	phiraRecordRks,
	phiraRoundDifficulty,
	phiraStatsBucket,
	phiraThumbUrl,
} from "./phira-account";

test("parsePhiraUserInput accepts IDs, #IDs, Phira profile URLs, and name queries", () => {
	assert.deepEqual(parsePhiraUserInput("44"), { id: 44 });
	assert.deepEqual(parsePhiraUserInput("#44"), { id: 44 });
	assert.deepEqual(parsePhiraUserInput("https://phira.moe/user/44"), {
		id: 44,
	});
	assert.deepEqual(
		parsePhiraUserInput("https://phira.5wyxi.com/user/12345?tab=records"),
		{ id: 12345 },
	);
	assert.deepEqual(parsePhiraUserInput("phira.moe/user/9"), { id: 9 });
	assert.deepEqual(parsePhiraUserInput("Mivik"), { query: "Mivik" });
	assert.equal(parsePhiraUserInput("   "), null);
	// 0 or out-of-int32 IDs fall back to query text
	assert.deepEqual(parsePhiraUserInput("0"), { query: "0" });
	assert.deepEqual(parsePhiraUserInput("9999999999"), {
		query: "9999999999",
	});
});

test("parsePhiraChartInput accepts chart IDs, URLs, and title queries", () => {
	assert.deepEqual(parsePhiraChartInput("321"), { id: 321 });
	assert.deepEqual(parsePhiraChartInput("#321"), { id: 321 });
	assert.deepEqual(parsePhiraChartInput("https://phira.moe/chart/9876"), {
		id: 9876,
	});
	assert.deepEqual(
		parsePhiraChartInput("https://phira.5wyxi.com/chart/42/info"),
		{ id: 42 },
	);
	assert.deepEqual(parsePhiraChartInput("Rrhar'il"), { query: "Rrhar'il" });
	assert.equal(parsePhiraChartInput(""), null);
});

test("phiraThumbUrl matches Phira client thumbnail rewrite rules", () => {
	assert.equal(phiraThumbUrl(""), "");
	assert.equal(phiraThumbUrl(null), "");
	assert.equal(
		phiraThumbUrl("https://files.phira.cn/abc"),
		"https://files.phira.cn/abc.thumbnail",
	);
	assert.equal(
		phiraThumbUrl("https://files.phira.cn/abc.thumbnail"),
		"https://files.phira.cn/abc.thumbnail",
	);
	assert.equal(
		phiraThumbUrl("https://phira.5wyxi.com/files/xyz"),
		"https://phira.5wyxi.com/files/xyz.thumbnail",
	);
	assert.equal(
		phiraThumbUrl("https://phira.mivik.cn/img/1"),
		"https://phira.mivik.cn/img/1?imageView/0/w/347/h/200",
	);
	assert.equal(
		phiraThumbUrl("https://cdn.example.com/pic.png"),
		"https://cdn.example.com/pic.png",
	);
});

test("parsePhiraRank and phiraStatsBucket classify standard and custom levels", () => {
	assert.deepEqual(parsePhiraRank("IN Lv.15"), { rank: "IN", label: "IN" });
	assert.deepEqual(parsePhiraRank("AT Lv.16"), { rank: "AT", label: "AT" });
	assert.deepEqual(parsePhiraRank("ez 5"), { rank: "EZ", label: "EZ" });
	assert.deepEqual(parsePhiraRank("HD Lv.11"), { rank: "HD", label: "HD" });
	assert.deepEqual(parsePhiraRank("SP Lv.?"), { rank: "SP", label: "SP" });
	assert.deepEqual(parsePhiraRank("EX Lv.17"), { rank: "SP", label: "EX" });
	assert.deepEqual(parsePhiraRank("CUSTOMLONG Lv.15"), {
		rank: "SP",
		label: "SP",
	});
	assert.deepEqual(parsePhiraRank(""), { rank: "SP", label: "SP" });

	assert.equal(phiraStatsBucket("IN Lv.15", 15.2), "IN");
	assert.equal(phiraStatsBucket("SP Lv.?", 6.5), "EZ");
	assert.equal(phiraStatsBucket("SP Lv.?", 11.4), "HD");
	assert.equal(phiraStatsBucket("SP Lv.?", 15.6), "IN");
	assert.equal(phiraStatsBucket("SP Lv.?", 16.2), "AT");
});

test("phira numeric helpers round float32 noise, scale acc, compute RKS, and rate scores", () => {
	assert.equal(phiraRoundDifficulty(15.300001), 15.3);
	assert.equal(phiraRoundDifficulty(-1), 0);
	assert.equal(phiraRoundDifficulty(Number.NaN), 0);

	assert.equal(phiraAccPercent(0.9925), 99.25);
	assert.equal(phiraAccPercent(1), 100);
	assert.equal(phiraAccPercent(98.5), 98.5);
	assert.equal(phiraAccPercent(-0.1), 0);

	assert.equal(phiraRecordRks(100, 15.5), 15.5);
	assert.equal(phiraRecordRks(69.99, 15.5), 0);
	assert.ok(
		Math.abs(phiraRecordRks(95, 15) - ((95 - 55) / 45) ** 2 * 15) < 1e-9,
	);

	assert.equal(phiraRating(1_000_000, true), "phi");
	assert.equal(phiraRating(995_000, true), "FC");
	assert.equal(phiraRating(970_000, false), "V");
	assert.equal(phiraRating(930_000, false), "S");
	assert.equal(phiraRating(890_000, false), "A");
	assert.equal(phiraRating(830_000, false), "B");
	assert.equal(phiraRating(710_000, false), "C");
	assert.equal(phiraRating(650_000, false), "F");
});

test("phiraBadgeLabels, URLs, best-per-chart deduplication, and chart options", () => {
	assert.deepEqual(
		phiraBadgeLabels({
			badges: ["admin", "dev", "admin", ""],
			badgeNames: { admin: "Admin" },
		}),
		["Admin", "dev"],
	);
	assert.equal(phiraProfileUrl(44), "https://phira.moe/user/44");
	assert.equal(phiraChartUrl(101), "https://phira.moe/chart/101");

	const user: PhiraUser = {
		id: 44,
		name: "Tester",
		avatar: null,
		badges: [],
		badgeNames: {},
		language: "en",
		bio: null,
		exp: 100,
		rks: 15.2,
		roles: 0,
		joined: "2024-01-01T00:00:00Z",
		lastLogin: "2026-01-01T00:00:00Z",
	};
	const mkChart = (
		id: number,
		name: string,
		level: string,
		diff: number,
	): PhiraChart => ({
		id,
		name,
		level,
		difficulty: diff,
		charter: "C",
		composer: "M",
		illustrator: "I",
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
		rating: 4.8,
		ratingCount: 10,
		created: "",
		updated: "",
		chartUpdated: "",
	});
	const mkRec = (
		id: number,
		chart: number,
		score: number,
		accuracy: number,
		fullCombo: boolean,
	): PhiraRecord => ({
		id,
		player: 44,
		chart,
		score,
		accuracy,
		perfect: 500,
		good: fullCombo ? 0 : 2,
		bad: 0,
		miss: fullCombo ? 0 : 1,
		speed: 1,
		maxCombo: 500,
		fullCombo,
		best: true,
		mods: 0,
		time: "2026-01-01T00:00:00Z",
	});

	const snapshot: PhiraSnapshot = {
		user,
		pool: {
			rks: 15.2,
			best: [{ record: 2, chart: 10, rks: 15.5 }],
			recent: [{ record: 3, chart: 20, rks: 14.9 }],
		},
		records: {
			"1": mkRec(1, 10, 980_000, 0.98, false),
			"2": mkRec(2, 10, 995_000, 0.995, true),
			"3": mkRec(3, 20, 1_000_000, 1, true),
		},
		charts: {
			"10": mkChart(10, "Song A", "IN Lv.15", 15.6),
			"20": mkChart(20, "Song B", "SP Lv.?", 14.9),
		},
		recentIds: [3, 2, 1],
		syncedAt: "2026-01-01T00:00:00Z",
		rev: "rev1",
	};

	const best = phiraBestRecordsByChart(snapshot);
	assert.equal(best.get(10)?.record.id, 2);
	assert.equal(best.get(10)?.poolRks, 15.5);
	assert.equal(best.get(20)?.record.id, 3);

	const options = phiraChartOptionsFromSnapshot(snapshot);
	assert.equal(options.length, 2);
	assert.equal(options[0]?.id, 10);
	assert.equal(options[0]?.inPool, "best");
	assert.equal(options[1]?.id, 20);
	assert.equal(options[1]?.inPool, "recent");
	assert.equal(options[1]?.rank, "SP");
});
