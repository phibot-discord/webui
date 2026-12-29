import { join } from "node:path";
import {
	type PhiraChart,
	type PhiraLdbItem,
	type PhiraRecord,
	type PhiraSnapshot,
	type PhiraStandardRank,
	parsePhiraRank,
	phiraAccPercent,
	phiraBadgeLabels,
	phiraBestRecordsByChart,
	phiraRating,
	phiraRecordRks,
	phiraRoundDifficulty,
	phiraStatsBucket,
} from "@/lib/phira-account";
import { prefetchIlls } from "@/server/ill";
import {
	fetchPhiraChart,
	fetchPhiraLeaderboard,
	fetchPhiraPlayerChartRecords,
} from "@/server/phira-api";
import type { PhiraHistory } from "@/server/phira-bound";
import {
	isAllowedPhiraImageUrl,
	type PhiraImageRequest,
	phiraImageKey,
	prefetchPhiraImages,
} from "@/server/phira-images";
import { buildRksHistogram, slotsStddev } from "./b30-analysis";
import {
	cardCopy,
	fill,
	localizeSuggestFields,
	type PhiLocale,
	resolvePhiLocale,
} from "./card-i18n";
import { type Catalog, chosenIll } from "./catalog";
import type { LineSeg } from "./charts";
import { fCompute } from "./fcompute";
import type { UpdateBox, UpdateTile } from "./history";
import type { Board, Placement } from "./leaderboard";
import type { UserNotes } from "./notes";
import type { PhiRuntime } from "./runtime";
import { buildPolyline } from "./save-history";
import { rankBand } from "./score-avg";
import type { LookupState, PhiraSongMeta, SongCardData } from "./song-card";
import { rksGoal, roundUp } from "./targets";

const LEVELS: readonly PhiraStandardRank[] = ["EZ", "HD", "IN", "AT"];
const PHIRA_BEST_SLOTS = 20;
const PHIRA_RECENT_SLOTS = 10;
const PHIRA_POOL_SLOTS = PHIRA_BEST_SLOTS + PHIRA_RECENT_SLOTS;
const UPDATE_ROW_TILES = 5;
const HISTORY_DAY = 10;
const HISTORY_DATE = 10;
const HISTORY_TOT = 50;

function htmlImage(rt: PhiRuntime, rel: string) {
	return join(rt.getInfo.resources, "html", rel);
}

function accForTargetRks(targetRks: number, difficulty: number): number {
	if (!(difficulty > 0)) return Number.POSITIVE_INFINITY;
	if (targetRks <= 0) return 70;
	return 55 + 45 * Math.sqrt(targetRks / difficulty);
}

function pushTypeFor(acc: number): number {
	if (acc >= 100) return 4;
	if (acc >= 99.85) return 3;
	if (acc >= 99.5) return 2;
	if (acc >= 98.5) return 1;
	return 0;
}

function phiraSuggest(
	currentAcc: number,
	currentRks: number,
	difficulty: number,
	floorRks: number,
	inBestPool: boolean,
	deltaRks: number,
): { suggest: string; suggestType?: number } {
	if (currentAcc >= 100 || !(difficulty > 0) || !(deltaRks > 0)) {
		return { suggest: "无法推分" };
	}
	const targetRks = (inBestPool ? currentRks : floorRks) + deltaRks;
	if (targetRks > difficulty + 1e-9) return { suggest: "无法推分" };
	const need = accForTargetRks(targetRks, difficulty);
	if (!Number.isFinite(need) || need > 100 + 1e-6) {
		return { suggest: "无法推分" };
	}
	const clamped = Math.min(100, roundUp(Math.max(need, currentAcc + 0.01), 2));
	return {
		suggest: `${clamped.toFixed(2)}%`,
		suggestType: pushTypeFor(clamped),
	};
}

function buildPhiraStats(snapshot: PhiraSnapshot) {
	const best = phiraBestRecordsByChart(snapshot);
	const buckets = new Map<
		PhiraStandardRank,
		{
			title: PhiraStandardRank;
			Rating: string;
			unlock: number;
			tot: number;
			cleared: number;
			fc: number;
			phi: number;
			real_score: number;
			tot_score: number;
			highest: number;
			lowest: number;
		}
	>();
	for (const lv of LEVELS) {
		buckets.set(lv, {
			title: lv,
			Rating: "NEW",
			unlock: 0,
			tot: 0,
			cleared: 0,
			fc: 0,
			phi: 0,
			real_score: 0,
			tot_score: 0,
			highest: 0,
			lowest: 0,
		});
	}

	for (const [chartId, { record }] of best) {
		const chart = snapshot.charts[String(chartId)];
		const diff = phiraRoundDifficulty(chart?.difficulty ?? 0);
		const key = phiraStatsBucket(chart?.level, diff);
		const b = buckets.get(key)!;
		b.unlock += 1;
		b.tot += 1;
		b.tot_score += 1_000_000;
		b.real_score += Math.max(0, Math.min(1_000_000, Math.round(record.score)));
		const cleared = record.score >= 700_000;
		if (cleared) b.cleared += 1;
		if (record.fullCombo) b.fc += 1;
		if (record.score >= 1_000_000) b.phi += 1;
		if (diff > 0) {
			if (diff > b.highest) b.highest = diff;
			if (b.lowest === 0 || diff < b.lowest) b.lowest = diff;
		}
	}

	return LEVELS.map((lv) => {
		const b = buckets.get(lv)!;
		if (b.tot > 0) {
			if (b.phi === b.tot) b.Rating = "phi";
			else if (b.fc === b.tot) b.Rating = "FC";
			else {
				const avgScore = b.real_score / b.tot;
				b.Rating = fCompute.rate(avgScore, false);
			}
		}
		return b;
	});
}

type PhiraRowItem = {
	id: string;
	song: string;
	rank: string;
	difficulty: number;
	rks: number;
	score: number;
	acc: number;
	Rating: string;
	illustration: string;
	num: number;
	suggest: string;
	suggestType?: number;
	cross?: string;
	poolKind?: "best" | "recent" | "overflow";
	slotLabel?: string;
	isPoolGold?: boolean;
};

function makePhiraRow(args: {
	chartId: number;
	chart: PhiraChart | undefined;
	record: PhiraRecord;
	rks: number;
	num: number;
	ill: string;
	suggest: { suggest: string; suggestType?: number };
	poolKind?: "best" | "recent" | "overflow";
	slotLabel?: string;
	isPoolGold?: boolean;
	cross?: string;
}): PhiraRowItem {
	const { chart, record } = args;
	const { rank } = parsePhiraRank(chart?.level);
	const acc = phiraAccPercent(record.accuracy);
	const difficulty = phiraRoundDifficulty(chart?.difficulty ?? 0);
	const rating = phiraRating(record.score, record.fullCombo);
	return {
		id: `phira:${args.chartId}`,
		song: chart?.name || `Chart #${args.chartId}`,
		rank,
		difficulty,
		rks: args.rks,
		score: Math.round(record.score),
		acc,
		Rating: rating,
		illustration: args.ill,
		num: args.num,
		suggest: args.suggest.suggest,
		...(args.suggest.suggestType != null
			? { suggestType: args.suggest.suggestType }
			: {}),
		...(args.cross ? { cross: args.cross } : {}),
		...(args.poolKind ? { poolKind: args.poolKind } : {}),
		...(args.slotLabel ? { slotLabel: args.slotLabel } : {}),
		...(args.isPoolGold ? { isPoolGold: true } : {}),
	};
}

export async function buildPhiraB19Card(
	rt: PhiRuntime,
	snapshot: PhiraSnapshot,
	catalog: Catalog,
	opts: {
		nnum?: number;
		mode?: "b30" | "x30" | "fc30" | "ap30" | "ct30" | "p30";
		accMin?: number;
		locale?: PhiLocale | string;
		notes: UserNotes;
		showRecordStats?: boolean;
	},
) {
	const notes = opts.notes;
	const locale = resolvePhiLocale(opts.locale, notes.locale);
	const t = cardCopy(locale);
	const nnum = opts.nnum ?? 33;
	const mode = opts.mode ?? "b30";
	const isMainB30 = mode === "b30" && opts.accMin == null;

	const bestByChart = phiraBestRecordsByChart(snapshot);
	const poolRks = snapshot.pool.rks || snapshot.user.rks || 0;
	const goal = rksGoal(poolRks);
	const deltaRks = Math.max(0, (goal - poolRks) * PHIRA_POOL_SLOTS);
	const b20Floor =
		snapshot.pool.best.length < PHIRA_BEST_SLOTS
			? 0
			: Math.min(...snapshot.pool.best.map((e) => e.rks));
	const bestChartSet = new Set(snapshot.pool.best.map((e) => e.chart));

	type RawEntry = {
		chartId: number;
		chart: PhiraChart | undefined;
		record: PhiraRecord;
		rks: number;
		poolKind?: "best" | "recent" | "overflow";
		slotLabel?: string;
		isPoolGold?: boolean;
		cross?: string;
	};

	const rawEntries: RawEntry[] = [];
	const chips: string[] = [`Phira #${snapshot.user.id}`];
	let modeLabel = "";

	if (isMainB30) {
		const bestSorted = [...snapshot.pool.best]
			.sort((a, b) => b.rks - a.rks)
			.slice(0, PHIRA_BEST_SLOTS);
		bestSorted.forEach((entry, idx) => {
			const record =
				snapshot.records[String(entry.record)] ??
				bestByChart.get(entry.chart)?.record;
			if (!record) return;
			rawEntries.push({
				chartId: entry.chart,
				chart: snapshot.charts[String(entry.chart)],
				record,
				rks: entry.rks,
				poolKind: "best",
				slotLabel: `B${idx + 1}`,
			});
		});

		const recentSorted = [...snapshot.pool.recent]
			.sort((a, b) => b.rks - a.rks)
			.slice(0, PHIRA_RECENT_SLOTS);
		recentSorted.forEach((entry, idx) => {
			const record =
				snapshot.records[String(entry.record)] ??
				bestByChart.get(entry.chart)?.record;
			if (!record) return;
			rawEntries.push({
				chartId: entry.chart,
				chart: snapshot.charts[String(entry.chart)],
				record,
				rks: entry.rks,
				poolKind: "recent",
				slotLabel: `R${idx + 1}`,
				isPoolGold: true,
			});
		});

		const extraSlots = Math.max(0, nnum - PHIRA_POOL_SLOTS);
		if (extraSlots > 0) {
			const overflow = [...bestByChart.entries()]
				.filter(([chartId]) => !bestChartSet.has(chartId))
				.map(([chartId, { record, poolRks: pr }]) => {
					const chart = snapshot.charts[String(chartId)];
					const diff = phiraRoundDifficulty(chart?.difficulty ?? 0);
					const rks =
						pr ?? phiraRecordRks(phiraAccPercent(record.accuracy), diff);
					return { chartId, chart, record, rks };
				})
				.filter((x) => x.rks > 0)
				.sort((a, b) => b.rks - a.rks || b.record.score - a.record.score)
				.slice(0, extraSlots);
			for (const item of overflow) {
				rawEntries.push({ ...item, poolKind: "overflow" });
			}
		}
	} else {
		const allCandidates = [...bestByChart.entries()].map(
			([chartId, { record, poolRks: pr }]) => {
				const chart = snapshot.charts[String(chartId)];
				const diff = phiraRoundDifficulty(chart?.difficulty ?? 0);
				const acc = phiraAccPercent(record.accuracy);
				const rks = pr ?? phiraRecordRks(acc, diff);
				return { chartId, chart, record, diff, acc, rks };
			},
		);

		let filtered = allCandidates;
		if (opts.accMin != null) {
			filtered = allCandidates
				.filter((x) => x.acc >= opts.accMin! && x.rks > 0)
				.sort((a, b) => b.rks - a.rks || b.record.score - a.record.score);
			chips.push(fill(t.accLimited, { n: opts.accMin }));
		} else if (mode === "p30" || mode === "ap30") {
			filtered = allCandidates
				.filter((x) => x.record.score >= 1_000_000 || x.acc >= 100)
				.sort((a, b) => b.rks - a.rks || b.diff - a.diff);
			if (mode === "ap30") modeLabel = t.ap30Mode;
			else chips.push(t.apMode);
		} else if (mode === "fc30") {
			filtered = allCandidates
				.filter((x) => x.record.fullCombo && x.record.score < 1_000_000)
				.sort((a, b) => b.rks - a.rks || b.record.score - a.record.score);
			modeLabel = t.fcMode;
		} else if (mode === "x30") {
			filtered = allCandidates
				.filter(
					(x) =>
						x.record.good === 1 && x.record.bad === 0 && x.record.miss === 0,
				)
				.sort((a, b) => b.rks - a.rks || b.record.score - a.record.score);
			modeLabel = t.x30Mode;
		} else if (mode === "ct30") {
			filtered = allCandidates
				.filter((x) => x.diff > poolRks && !bestChartSet.has(x.chartId))
				.sort((a, b) => b.diff - a.diff || b.acc - a.acc);
			modeLabel = t.ctMode;
			if (filtered.length > 0)
				chips.push(fill(t.ctCount, { n: filtered.length }));
		}

		for (const item of filtered.slice(0, nnum)) {
			rawEntries.push({
				chartId: item.chartId,
				chart: item.chart,
				record: item.record,
				rks: item.rks,
				...(mode === "ct30"
					? { cross: `+${(item.diff - poolRks).toFixed(2)}` }
					: {}),
			});
		}
	}

	const imgReqs: PhiraImageRequest[] = [];
	if (snapshot.user.avatar && isAllowedPhiraImageUrl(snapshot.user.avatar)) {
		imgReqs.push({ url: snapshot.user.avatar, thumb: false });
	}
	for (const e of rawEntries) {
		if (e.chart?.illustration && isAllowedPhiraImageUrl(e.chart.illustration)) {
			imgReqs.push({ url: e.chart.illustration, thumb: true });
		}
	}
	const { map: imgMap, transientFailed: imagesFailed } =
		await prefetchPhiraImages(imgReqs, { ref: true });

	const avatarSrc = snapshot.user.avatar
		? (imgMap.get(phiraImageKey(snapshot.user.avatar, false)) ?? "")
		: "";
	const background = chosenIll(catalog, notes.cardBackground, "blur");

	const b19_list: PhiraRowItem[] = rawEntries.map((entry, idx) => {
		const ill =
			(entry.chart?.illustration
				? imgMap.get(phiraImageKey(entry.chart.illustration, true))
				: undefined) || catalog.fallbackIll;
		const diff = phiraRoundDifficulty(entry.chart?.difficulty ?? 0);
		const acc = phiraAccPercent(entry.record.accuracy);
		const inBest = bestChartSet.has(entry.chartId);
		const suggest =
			isMainB30 || mode === "ct30"
				? phiraSuggest(acc, entry.rks, diff, b20Floor, inBest, deltaRks)
				: { suggest: "无法推分" };
		return makePhiraRow({
			chartId: entry.chartId,
			chart: entry.chart,
			record: entry.record,
			rks: entry.rks,
			num: idx + 1,
			ill,
			suggest,
			poolKind: entry.poolKind,
			slotLabel: entry.slotLabel,
			isPoolGold: entry.isPoolGold,
			cross: entry.cross,
		});
	});

	localizeSuggestFields(b19_list, t);

	const icons = [
		background,
		htmlImage(rt, "avatar/Introduction.png"),
		...new Set(b19_list.map((r) => r.Rating).filter(Boolean)).values(),
	].map((x) => (x.includes("/") ? x : htmlImage(rt, `otherimg/${x}.png`)));
	prefetchIlls(icons);

	const crossList = mode === "ct30";
	const histSlots = isMainB30
		? [
				...b19_list
					.filter((r) => r.poolKind === "best")
					.map((r, i) => ({
						id: r.id,
						rank: r.rank,
						rks: r.rks,
						kind: "best" as const,
						slot: `B${i + 1}`,
					})),
				...b19_list
					.filter((r) => r.poolKind === "recent")
					.map((r, i) => ({
						id: r.id,
						rank: r.rank,
						rks: r.rks,
						kind: "phi" as const,
						slot: `R${i + 1}`,
					})),
			]
		: b19_list.slice(0, 30).map((r, i) => ({
				id: r.id,
				rank: r.rank,
				rks: r.rks,
				kind: "best" as const,
				slot: `B${i + 1}`,
			}));

	const hasRecent = histSlots.some((s) => s.kind === "phi");
	const bestCount = histSlots.filter((s) => s.kind === "best").length;
	const recentCount = histSlots.filter((s) => s.kind === "phi").length;
	const b30Analysis =
		!crossList &&
		notes.showB30Analysis !== false &&
		nnum === 33 &&
		histSlots.length
			? {
					histogram: buildRksHistogram(histSlots),
					histogramPhiSlots: hasRecent,
					histogramPhiLabel: hasRecent ? `R1-R${recentCount}` : undefined,
					histogramBestLabel: isMainB30 ? `B1-B${bestCount}` : `1-${bestCount}`,
					tagAnalysis: null,
					tagMeta: "",
					tagPoolNote: "",
					tagMessage: "",
					radarHtml: "",
					showTags: false,
					histogramWide: true,
					tagLookupFailed: false,
				}
			: null;

	const stats = buildPhiraStats(snapshot);
	const gameuser = {
		avatar: "Introduction",
		avatarSrc,
		ChallengeMode: 0,
		ChallengeModeRank: 0,
		rks: poolRks,
		data: "",
		PlayerId: rt.fCompute.convertRichText(
			snapshot.user.name || `#${snapshot.user.id}`,
		),
	};

	const overflowIdx = isMainB30
		? b19_list.findIndex((r) => r.poolKind === "overflow")
		: -1;

	return {
		phira: true,
		poolMode: isMainB30 ? "phira" : undefined,
		...(overflowIdx >= 0 ? { overflowAt: overflowIdx } : {}),
		phi: undefined,
		b19_list,
		Date: rt.fCompute.formatDate(snapshot.syncedAt),
		background,
		theme: notes.theme || "default",
		gameuser,
		stats,
		spInfo: modeLabel ? [modeLabel, ...chips] : chips,
		chips,
		locale,
		rksStddev: crossList ? 0 : slotsStddev(histSlots),
		b30Analysis,
		renderPartial: imagesFailed > 0,
		missing: [],
		externalMs: 0,
	};
}

function phiraAccRksCurve(snapshot: PhiraSnapshot) {
	const bestEntries = snapshot.pool.best
		.map((e) => {
			const rec = snapshot.records[String(e.record)];
			return rec ? { acc: phiraAccPercent(rec.accuracy), rks: e.rks } : null;
		})
		.filter((x): x is { acc: number; rks: number } => Boolean(x));
	const recentEntries = snapshot.pool.recent
		.map((e) => {
			const rec = snapshot.records[String(e.record)];
			return rec ? { acc: phiraAccPercent(rec.accuracy), rks: e.rks } : null;
		})
		.filter((x): x is { acc: number; rks: number } => Boolean(x));
	const combined = [...bestEntries, ...recentEntries];
	if (!combined.length) {
		return {
			acc_rks_data: [] as LineSeg[],
			acc_rks_range: [0, 1],
			acc_rks_AccRange: [] as [number, number][],
		};
	}

	const minPoolAcc = Math.min(...combined.map((x) => x.acc));
	const from = Math.max(0, Math.min(100, Math.floor(minPoolAcc * 2) / 2));
	const accRange: number[] = [from];
	const pts: [number, number][] = [];
	let rksMin = Number.POSITIVE_INFINITY;
	let rksMax = 0;

	for (let acc = from; acc <= 100.0001; acc += 0.5) {
		const threshold = Math.min(100, acc);
		let sum = 0;
		for (const item of combined) {
			if (item.acc >= threshold) sum += item.rks;
		}
		const val = sum / PHIRA_POOL_SLOTS;
		pts.push([threshold, val]);
		if (val < rksMin) rksMin = val;
		if (val > rksMax) rksMax = val;
	}
	if (accRange[accRange.length - 1]! < 100) accRange.push(100);
	const span =
		!Number.isFinite(rksMin) || rksMin === rksMax
			? [Math.max(0, rksMax - 0.1), rksMax + 0.1]
			: [rksMin, rksMax];

	const segs: LineSeg[] = [];
	for (let i = 1; i < pts.length; i++) {
		const prev = pts[i - 1]!;
		const cur = pts[i]!;
		segs.push([
			fCompute.range(prev[0], accRange),
			fCompute.range(prev[1], span),
			fCompute.range(cur[0], accRange),
			fCompute.range(cur[1], span),
		]);
	}
	const spanAcc = Math.max(1, 100 - from);
	const tickCount = Math.min(6, Math.max(2, Math.round(spanAcc / 2)));
	const positions: [number, number][] = [];
	for (let i = 0; i <= tickCount; i++) {
		const v = from + (spanAcc * i) / tickCount;
		positions.push([Math.round(v * 100) / 100, (i / tickCount) * 100]);
	}
	return {
		acc_rks_data: segs,
		acc_rks_range: span,
		acc_rks_AccRange: positions,
	};
}

function phiraRksPolyline(history: PhiraHistory) {
	const points: { t: number; value: number }[] = [];
	for (const p of history.rks || []) {
		const t = Date.parse(p.date);
		const value = Number(p.value);
		if (Number.isFinite(t) && Number.isFinite(value)) {
			points.push({ t, value });
		}
	}
	if (!points.length) {
		return {
			rks_history: [] as LineSeg[],
			rks_range: [0, 1],
			rks_date: ["", ""] as [string, string],
		};
	}
	const { segs, range, dateSpan } = buildPolyline(points);
	if (range[0] === range[1]) {
		range[0] -= 0.01;
		range[1] += 0.01;
	}
	return {
		rks_history: segs,
		rks_range: range,
		rks_date: [
			fCompute.formatDate(dateSpan[0]),
			fCompute.formatDate(dateSpan[1]),
		] as [string, string],
	};
}

export async function buildPhiraInfoCard(
	rt: PhiRuntime,
	snapshot: PhiraSnapshot,
	history: PhiraHistory,
	catalog: Catalog,
	opts: { locale?: PhiLocale | string; notes: UserNotes },
) {
	const notes = opts.notes;
	const locale = resolvePhiLocale(opts.locale, notes.locale);
	const topChartId =
		snapshot.pool.best[0]?.chart ?? snapshot.pool.recent[0]?.chart;
	const topChart =
		topChartId != null ? snapshot.charts[String(topChartId)] : undefined;

	const imgReqs: PhiraImageRequest[] = [];
	if (snapshot.user.avatar && isAllowedPhiraImageUrl(snapshot.user.avatar)) {
		imgReqs.push({ url: snapshot.user.avatar, thumb: false });
	}
	if (topChart?.illustration && isAllowedPhiraImageUrl(topChart.illustration)) {
		imgReqs.push({ url: topChart.illustration, thumb: false });
	}
	const { map: imgMap, transientFailed: imagesFailed } =
		await prefetchPhiraImages(imgReqs, { ref: true });

	const avatarSrc = snapshot.user.avatar
		? (imgMap.get(phiraImageKey(snapshot.user.avatar, false)) ?? "")
		: "";
	const ownBanner = topChart?.illustration
		? imgMap.get(phiraImageKey(topChart.illustration, false))
		: undefined;
	const banner =
		ownBanner ||
		chosenIll(catalog, notes.cardBackground, "low") ||
		catalog.fallbackIll ||
		"";
	const background = chosenIll(catalog, notes.cardBackground, "blur");

	const stats = buildPhiraStats(snapshot);
	const ratings = stats.map((s) => s.Rating).filter(Boolean);
	prefetchIlls(
		[
			background,
			banner,
			htmlImage(rt, "avatar/Introduction.png"),
			...new Set(ratings)
				.values()
				.map((r) => htmlImage(rt, `otherimg/${r}.png`)),
		].filter(
			(x) => Boolean(x) && !x.startsWith("data:") && !x.startsWith("phi-mem:"),
		),
	);

	const badges = phiraBadgeLabels(snapshot.user);
	const bioText = snapshot.user.bio?.trim() ?? "";
	const introLines = [
		...(badges.length ? [badges.join(" · ")] : []),
		...(bioText ? [bioText] : []),
	].join("\n");

	const line = phiraRksPolyline(history);
	const acc = phiraAccRksCurve(snapshot);

	const gameuser = {
		avatar: "Introduction",
		avatarSrc,
		ChallengeMode: 0,
		ChallengeModeRank: 0,
		rks: snapshot.pool.rks || snapshot.user.rks || 0,
		data: "",
		selfIntro: rt.fCompute.convertRichText(introLines) ?? "",
		backgroundurl: banner,
		bannerOwn: Boolean(ownBanner),
		PlayerId: rt.fCompute.convertRichText(
			snapshot.user.name || `#${snapshot.user.id}`,
		),
	};

	return {
		phira: true,
		gameuser,
		userstats: stats,
		rks_history: line.rks_history,
		data_history: [],
		rks_range: line.rks_range,
		data_range: [0, 1],
		data_date: ["", ""],
		rks_date: line.rks_date,
		acc_rks_data: acc.acc_rks_data,
		acc_rks_range: acc.acc_rks_range,
		acc_rks_AccRange: acc.acc_rks_AccRange,
		background,
		theme: notes.theme || "default",
		locale,
		renderPartial: imagesFailed > 0,
		missing: [],
		externalMs: 0,
	};
}

function comWidth(num: number) {
	return num * 135 + 20 * num - 20;
}

export async function buildPhiraUpdateCard(
	rt: PhiRuntime,
	snapshot: PhiraSnapshot,
	history: PhiraHistory,
	catalog: Catalog,
	opts: { locale?: PhiLocale | string; notes: UserNotes },
) {
	const notes = opts.notes;
	const locale = resolvePhiLocale(opts.locale, notes.locale);

	const poolChartIds = new Set<number>([
		...snapshot.pool.best.map((e) => e.chart),
		...snapshot.pool.recent.map((e) => e.chart),
	]);

	const byDay = new Map<
		string,
		{ label: string; time: number; items: typeof history.updates }
	>();
	for (const u of history.updates || []) {
		const ms = Date.parse(u.time) || Date.now();
		const dayKey = rt.fCompute.formatDate(ms, "YYYY/MM/DD");
		const fullLabel = rt.fCompute.formatDate(ms);
		let g = byDay.get(dayKey);
		if (!g) {
			g = { label: fullLabel, time: ms, items: [] };
			byDay.set(dayKey, g);
		}
		if (ms > g.time) {
			g.time = ms;
			g.label = fullLabel;
		}
		g.items.push(u);
	}

	const sortedGroups = [...byDay.values()].sort((a, b) => b.time - a.time);
	const chosenGroups: Array<{
		date: string;
		color: string;
		update_num: number;
		items: typeof history.updates;
	}> = [];
	let show = 0;
	for (let i = 0; i < sortedGroups.length; i++) {
		const g = sortedGroups[i]!;
		const update_num = g.items.length;
		if (
			i >= HISTORY_DATE ||
			HISTORY_TOT < show + Math.min(HISTORY_DAY, update_num)
		) {
			break;
		}
		const ranked = [...g.items]
			.sort((a, b) => b.rks - a.rks || b.score - a.score)
			.slice(0, Math.min(HISTORY_DAY, HISTORY_TOT - show));
		show += ranked.length;
		chosenGroups.push({
			date: g.label,
			color: String(rt.fCompute.getRandomBgColor()),
			update_num,
			items: ranked,
		});
	}

	const recentSnaps = (history.snaps || []).slice(-2);
	const imgReqs: PhiraImageRequest[] = [];
	for (const g of chosenGroups) {
		for (const u of g.items) {
			const url =
				u.illustration || snapshot.charts[String(u.chartId)]?.illustration;
			if (url && isAllowedPhiraImageUrl(url))
				imgReqs.push({ url, thumb: true });
		}
	}
	for (const s of recentSnaps) {
		for (const item of [...s.best, ...s.recent]) {
			const url =
				item.illustration || snapshot.charts[String(item.chart)]?.illustration;
			if (url && isAllowedPhiraImageUrl(url))
				imgReqs.push({ url, thumb: true });
		}
	}
	const { map: imgMap, transientFailed: imagesFailed } =
		await prefetchPhiraImages(imgReqs, { ref: true });

	const groups = chosenGroups.map((g) => ({
		date: g.date,
		color: g.color,
		update_num: g.update_num,
		song: g.items.map((u): UpdateTile => {
			const url =
				u.illustration ||
				snapshot.charts[String(u.chartId)]?.illustration ||
				"";
			const ill =
				(url ? imgMap.get(phiraImageKey(url, true)) : undefined) ||
				catalog.fallbackIll;
			return {
				song: u.song,
				rank: u.rank,
				illustration: ill,
				Rating: phiraRating(u.score, u.fc),
				acc_new: u.acc,
				acc_old: u.prevAcc,
				score_new: u.score,
				score_old: u.prevScore,
				date_new: new Date(u.time),
				date_old: u.prevTime ? new Date(u.prevTime) : undefined,
				rks_new: u.rks,
				rks_old: u.prevRks ?? 0,
				difficulty: u.difficulty,
				chartId: `phira:${u.chartId}`,
				inB30: poolChartIds.has(u.chartId),
			};
		}),
	}));

	const box_line: UpdateBox[][] = [];
	let lineNum = UPDATE_ROW_TILES;
	let continued = false;
	const remaining = groups.map((x) => ({ ...x, song: [...x.song] }));
	while (remaining.length) {
		const head = remaining[0]!;
		const box = (song: UpdateTile[]): UpdateBox =>
			continued
				? { color: head.color, song, width: comWidth(song.length) }
				: {
						date: head.date,
						color: head.color,
						song,
						width: comWidth(song.length),
					};
		if (lineNum === UPDATE_ROW_TILES) {
			const next = box(head.song.splice(0, UPDATE_ROW_TILES));
			box_line.push([next]);
			lineNum = next.song.length;
		} else {
			const next = box(head.song.splice(0, UPDATE_ROW_TILES - lineNum));
			box_line[box_line.length - 1]!.push(next);
			lineNum += next.song.length;
		}
		continued = true;
		if (!head.song.length) {
			const line = box_line[box_line.length - 1]!;
			line[line.length - 1]!.update_num = head.update_num;
			remaining.shift();
			continued = false;
		}
	}

	const hisb30Snaps = (history.snaps || []).map((s) => ({
		t: s.t,
		rks: s.rks,
		phi: s.recent.map((item) => {
			const url =
				item.illustration ||
				snapshot.charts[String(item.chart)]?.illustration ||
				"";
			return {
				id: `phira:${item.chart}`,
				rank: item.rank,
				name: item.name,
				difficulty: item.difficulty,
				ill:
					(url ? imgMap.get(phiraImageKey(url, true)) : undefined) ||
					catalog.fallbackIll,
			};
		}),
		b27: s.best.map((item) => {
			const url =
				item.illustration ||
				snapshot.charts[String(item.chart)]?.illustration ||
				"";
			return {
				id: `phira:${item.chart}`,
				rank: item.rank,
				name: item.name,
				difficulty: item.difficulty,
				ill:
					(url ? imgMap.get(phiraImageKey(url, true)) : undefined) ||
					catalog.fallbackIll,
			};
		}),
	}));

	const added: [string, string] = ["", ""];
	if (hisb30Snaps.length >= 2) {
		const prev = hisb30Snaps[hisb30Snaps.length - 2]!;
		const cur = hisb30Snaps[hisb30Snaps.length - 1]!;
		const d = Number(cur.rks) - Number(prev.rks);
		if (Math.abs(d) >= 1e-4) added[0] = `${d > 0 ? "+" : ""}${d.toFixed(4)}`;
	}

	const line = phiraRksPolyline(history);
	const background = chosenIll(catalog, notes.cardBackground, "blur");
	const ratings = new Set<string>();
	for (const row of box_line) {
		for (const b of row) {
			for (const s of b.song) {
				if (s.Rating) ratings.add(s.Rating);
			}
		}
	}
	prefetchIlls([
		background,
		...[...ratings].map((r) => htmlImage(rt, `otherimg/${r}.png`)),
	]);

	return {
		phira: true,
		PlayerId: rt.fCompute.convertRichText(
			snapshot.user.name || `#${snapshot.user.id}`,
		),
		Rks: (snapshot.pool.rks || snapshot.user.rks || 0).toFixed(4),
		Date: rt.fCompute.formatDate(snapshot.syncedAt),
		ChallengeMode: 0,
		ChallengeModeRank: 0,
		background,
		box_line,
		show,
		task_data: null,
		task_time: "",
		added_rks_notes: added,
		theme: notes.theme || "default",
		rks_date: line.rks_date,
		rks_history: line.rks_history,
		rks_range: line.rks_range,
		hisb30Snaps,
		locale,
		renderPartial: imagesFailed > 0,
		missing: [],
		externalMs: 0,
	};
}

function buildPhiraBoard(entries: PhiraLdbItem[]): Board | null {
	if (!entries.length) return null;
	const accs = entries
		.map((e) => phiraAccPercent(e.accuracy))
		.sort((a, b) => b - a);
	const n = accs.length;
	const ap = entries.filter(
		(e) => e.score >= 1_000_000 || phiraAccPercent(e.accuracy) >= 100,
	).length;
	const fc = entries.filter((e) => e.fullCombo || e.score >= 1_000_000).length;
	const nonAp = accs.filter((a) => a < 100);
	const minNonAp = nonAp.length ? Math.min(...nonAp) : 95;
	const span = Math.max(1, 100 - minNonAp);
	const step = span <= 2 ? 0.1 : span <= 5 ? 0.25 : span <= 10 ? 0.5 : 1;
	const binsCount = 20;
	const lo = Math.max(0, Math.round((100 - step * binsCount) * 100) / 100);
	const bins = new Array<number>(binsCount).fill(0);
	let below = 0;
	for (const a of nonAp) {
		if (a < lo) {
			below += 1;
		} else {
			const idx = Math.min(binsCount - 1, Math.floor((a - lo) / step + 1e-9));
			bins[idx] = (bins[idx] ?? 0) + 1;
		}
	}
	const q: number[] = [];
	for (let k = 0; k <= 200; k++) {
		const idx = Math.min(n - 1, Math.floor((k / 200) * (n - 1)));
		q.push(accs[idx] ?? 0);
	}
	return {
		v: 1,
		at: Date.now(),
		n,
		ap,
		fc,
		q,
		hist: { lo, step, bins, below },
	};
}

export async function buildPhiraSongCard(
	rt: PhiRuntime,
	snapshot: PhiraSnapshot,
	catalog: Catalog,
	opts: {
		chartId: number;
		locale: PhiLocale;
		notes: UserNotes;
		now?: Date;
	},
): Promise<
	| { templateId: string; data: Record<string, unknown> }
	| { error: "unknown_card"; status: 404 }
> {
	const cachedChart = snapshot.charts[String(opts.chartId)];
	const [liveChart, livePlayerRecs, ldbResult] = await Promise.all([
		fetchPhiraChart(opts.chartId).catch(() => null),
		fetchPhiraPlayerChartRecords(snapshot.user.id, opts.chartId).catch(
			() => null,
		),
		fetchPhiraLeaderboard(opts.chartId)
			.then((rows) => ({ ok: true as const, rows }))
			.catch(() => ({ ok: false as const, rows: [] as PhiraLdbItem[] })),
	]);

	const chart = liveChart ?? cachedChart;
	if (!chart) return { error: "unknown_card", status: 404 };

	const bestByChart = phiraBestRecordsByChart(snapshot);
	const fallbackRec = bestByChart.get(chart.id)?.record ?? null;
	const playerRecs = livePlayerRecs ?? [];
	const bestLive =
		playerRecs.find((r) => r.best) ??
		[...playerRecs].sort(
			(a, b) => b.score - a.score || b.accuracy - a.accuracy,
		)[0] ??
		null;
	const bestRec = bestLive ?? fallbackRec;

	const { rank } = parsePhiraRank(chart.level);
	const difficulty = phiraRoundDifficulty(chart.difficulty);
	const poolEntry = [...snapshot.pool.best, ...snapshot.pool.recent].find(
		(e) => bestRec && e.record === bestRec.id,
	);
	const record = bestRec
		? {
				score: Math.round(bestRec.score),
				acc: phiraAccPercent(bestRec.accuracy),
				fc: Boolean(bestRec.fullCombo),
				rks:
					poolEntry?.rks ??
					phiraRecordRks(phiraAccPercent(bestRec.accuracy), difficulty),
				rating: phiraRating(bestRec.score, bestRec.fullCombo),
			}
		: null;

	const ldb = ldbResult.rows;
	const ldbState: LookupState = ldbResult.ok ? "ok" : "failed";
	const board = ldbResult.ok ? buildPhiraBoard(ldb) : null;

	const myLdbEntry = ldb.find((item) => item.player === snapshot.user.id);
	let overall: Placement | null = null;
	if (myLdbEntry && ldb.length > 0) {
		const isAp = myLdbEntry.score >= 1_000_000;
		const tiedAp = isAp
			? Math.max(0, ldb.filter((x) => x.score >= 1_000_000).length - 1)
			: 0;
		overall = {
			rank: myLdbEntry.rank,
			total: ldb.length,
			of: ldb.length,
			percent: Math.min(100, (myLdbEntry.rank / ldb.length) * 100),
			ap: isAp,
			tied: tiedAp,
		};
	}

	const sampleRec = bestRec ?? ldb[0];
	const totalNotes = sampleRec
		? sampleRec.perfect + sampleRec.good + sampleRec.bad + sampleRec.miss
		: 0;

	const imgReqs: PhiraImageRequest[] = [];
	if (chart.illustration && isAllowedPhiraImageUrl(chart.illustration))
		imgReqs.push({ url: chart.illustration, thumb: false });
	if (snapshot.user.avatar && isAllowedPhiraImageUrl(snapshot.user.avatar)) {
		imgReqs.push({ url: snapshot.user.avatar, thumb: false });
	}
	const { map: imgMap, transientFailed: imagesFailed } =
		await prefetchPhiraImages(imgReqs, { ref: true });

	const jacket =
		(chart.illustration
			? imgMap.get(phiraImageKey(chart.illustration, false))
			: undefined) || catalog.fallbackIll;
	const avatarSrc = snapshot.user.avatar
		? (imgMap.get(phiraImageKey(snapshot.user.avatar, false)) ?? "")
		: "";

	prefetchIlls([
		htmlImage(rt, "avatar/Introduction.png"),
		...(record?.rating ? [htmlImage(rt, `otherimg/${record.rating}.png`)] : []),
	]);

	const apfc =
		ldbResult.ok && ldb.length > 0
			? {
					total: ldb.length,
					ap: ldb.filter(
						(x) => x.score >= 1_000_000 || phiraAccPercent(x.accuracy) >= 100,
					).length,
					fc: ldb.filter((x) => x.fullCombo || x.score >= 1_000_000).length,
				}
			: null;

	const phiraMeta: PhiraSongMeta = {
		chartId: chart.id,
		ranked: chart.ranked,
		stable: chart.stable,
		rating: chart.rating,
		ratingCount: chart.ratingCount,
		top15Count: ldb.length,
		top15MinScore: ldb.length ? Math.min(...ldb.map((x) => x.score)) : null,
		...(bestRec
			? {
					judges: {
						perfect: bestRec.perfect,
						good: bestRec.good,
						bad: bestRec.bad,
						miss: bestRec.miss,
						maxCombo: bestRec.maxCombo,
						speed: bestRec.speed || 1,
					},
				}
			: {}),
	};

	const playerRks = snapshot.pool.rks || snapshot.user.rks || 0;
	const songCard: SongCardData = {
		id: `phira:${chart.id}`,
		level: rank,
		title: chart.name || `Chart #${chart.id}`,
		composer: chart.composer || "",
		charter: chart.charter || "",
		illustrator: chart.illustrator || "",
		constant: difficulty,
		notes: totalNotes > 0 ? totalNotes : undefined,
		noteKinds: null,
		jacket,
		player: {
			name: snapshot.user.name || `#${snapshot.user.id}`,
			rks: playerRks,
			avatar: "Introduction",
			avatarSrc,
		},
		record,
		overall,
		band: null,
		rksBand: rankBand(playerRks),
		apfc,
		board,
		levels: [],
		state: {
			rank: ldbState,
			band: "none",
			apfc: ldbState,
			board: ldbState,
		},
		asOf: fCompute.formatDate(opts.now ?? new Date(), "YYYY-MM-DD"),
		phira: phiraMeta,
	};

	return {
		templateId: "phi/song/song",
		data: {
			songCard,
			background: jacket,
			renderPartial: imagesFailed > 0 || !ldbResult.ok,
			missing: [],
			externalMs: 0,
		},
	};
}
