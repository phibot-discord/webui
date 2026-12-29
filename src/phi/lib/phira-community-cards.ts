import { join } from "node:path";
import {
	type PhiraChart,
	type PhiraStandardRank,
	phiraStatsBucket,
} from "@/lib/phira-account";
import {
	type CommunityManualStore,
	type CommunityPlayEntry,
	type CommunitySnapshot,
	computeCommunityPool,
	filterCommunityFc30,
	filterCommunityX30,
	parseCommunityRank,
	resolveCommunityEntries,
	type SuonasiCatalog,
	suonasiOfflineCoverKey,
} from "@/lib/phira-community";
import { prefetchIlls } from "@/server/ill";
import {
	isAllowedPhiraImageUrl,
	type PhiraImageRequest,
	phiraImageKey,
	prefetchPhiraImages,
} from "@/server/phira-images";
import { prefetchSuonasiOfflineCovers } from "@/server/suonasi-api";
import {
	buildRksHistogram,
	getB30AnalysisRecords,
	slotsStddev,
} from "./b30-analysis";
import {
	cardCopy,
	fill,
	localizeSuggestFields,
	type PhiLocale,
	resolvePhiLocale,
} from "./card-i18n";
import { type Catalog, chosenIll } from "./catalog";
import { fCompute } from "./fcompute";
import type { UserNotes } from "./notes";
import type { PhiRuntime } from "./runtime";

const LEVELS: readonly PhiraStandardRank[] = ["EZ", "HD", "IN", "AT"];

function htmlImage(rt: PhiRuntime, rel: string) {
	return join(rt.getInfo.resources, "html", rel);
}

type CommunityRowItem = {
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
};

function buildCommunityStats(entries: readonly CommunityPlayEntry[]) {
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

	for (const entry of entries) {
		const key = phiraStatsBucket(
			entry.chart.badge || entry.phiraChart?.level,
			entry.difficulty,
		);
		const b = buckets.get(key)!;
		b.unlock += 1;
		b.tot += 1;
		b.tot_score += 1_000_000;
		b.real_score += Math.max(0, Math.min(1_000_000, Math.round(entry.score)));
		if (entry.score >= 700_000) b.cleared += 1;
		if (entry.fullCombo) b.fc += 1;
		if (entry.isPhi) b.phi += 1;
		if (entry.difficulty > 0) {
			if (entry.difficulty > b.highest) b.highest = entry.difficulty;
			if (b.lowest === 0 || entry.difficulty < b.lowest) {
				b.lowest = entry.difficulty;
			}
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

function phiraCoverForEntry(entry: CommunityPlayEntry): string | undefined {
	const ill = entry.phiraChart?.illustration?.trim();
	if (ill && isAllowedPhiraImageUrl(ill)) return ill;
	const cv = entry.chart.coverUrl?.trim();
	if (cv && isAllowedPhiraImageUrl(cv)) return cv;
	return undefined;
}

function makeCommunityRow(args: {
	entry: CommunityPlayEntry;
	num: number;
	ill: string;
	suggest: { suggest: string; suggestType?: number };
}): CommunityRowItem {
	const { entry } = args;
	return {
		id: `suonasi:${entry.chart.id}`,
		song:
			entry.chart.name || entry.phiraChart?.name || `Chart ${entry.chart.id}`,
		rank: entry.rank,
		difficulty: entry.difficulty,
		rks: entry.rks,
		score: Math.round(entry.score),
		acc: entry.acc,
		Rating: entry.rating,
		illustration: args.ill,
		num: args.num,
		suggest: args.suggest.suggest,
		...(args.suggest.suggestType != null
			? { suggestType: args.suggest.suggestType }
			: {}),
	};
}

export async function buildPhiraCommunityB19Card(
	rt: PhiRuntime,
	suonasiCatalog: SuonasiCatalog,
	snapshot: CommunitySnapshot,
	catalog: Catalog,
	opts: {
		nnum?: number;
		mode?: "b30" | "x30" | "fc30" | "ap30" | "p30";
		accMin?: number;
		locale?: PhiLocale | string;
		notes: UserNotes;
		manualStore?: CommunityManualStore | null;
		showRecordStats?: boolean;
		stddevExcludeP3?: boolean;
		fetchMissingCharts?: (
			ids: number[],
		) => Promise<{ charts: PhiraChart[]; failedChunks: number }>;
		onBackfillCharts?: (charts: PhiraChart[]) => void;
	},
) {
	const notes = opts.notes;
	const locale = resolvePhiLocale(opts.locale, notes.locale);
	const t = cardCopy(locale);
	const nnum = opts.nnum ?? 33;
	const mode = opts.mode ?? "b30";
	const isMainB30 = mode === "b30" && opts.accMin == null;

	const allEntries = resolveCommunityEntries(
		suonasiCatalog,
		snapshot,
		opts.manualStore,
	);
	const pool = computeCommunityPool(allEntries);

	const chips: string[] = [`Phira #${snapshot.user.id}`];
	if (suonasiCatalog.version) {
		chips.push(`Suonasi ${suonasiCatalog.version}`);
	} else {
		chips.push("Suonasi");
	}
	let modeLabel = "";

	let phiEntries: (CommunityPlayEntry | undefined)[] | undefined;
	let listEntries: CommunityPlayEntry[];

	if (isMainB30) {
		phiEntries = pool.phi;
		listEntries = pool.entries.slice(0, nnum);
	} else if (opts.accMin != null) {
		const filtered = pool.entries.filter(
			(e) => e.acc >= opts.accMin! && e.rks > 0,
		);
		const phis = filtered.filter((e) => e.isPhi);
		phiEntries = [phis[0], phis[1], phis[2]];
		listEntries = filtered.slice(0, nnum);
		chips.push(fill(t.accLimited, { n: opts.accMin }));
	} else if (mode === "p30") {
		const filtered = pool.entries.filter((e) => e.isPhi);
		phiEntries = [filtered[0], filtered[1], filtered[2]];
		listEntries = filtered.slice(0, nnum);
		chips.push(t.apMode);
	} else if (mode === "fc30") {
		phiEntries = undefined;
		listEntries = filterCommunityFc30(allEntries).slice(0, nnum);
		modeLabel = t.fcMode;
	} else if (mode === "ap30") {
		phiEntries = undefined;
		listEntries = pool.entries.filter((e) => e.isPhi).slice(0, nnum);
		modeLabel = t.ap30Mode;
	} else {
		phiEntries = undefined;
		listEntries = filterCommunityX30(allEntries).slice(0, nnum);
		modeLabel = t.x30Mode;
	}

	const displayed: CommunityPlayEntry[] = [];
	if (phiEntries) {
		for (const p of phiEntries) {
			if (p) displayed.push(p);
		}
	}
	for (const e of listEntries) displayed.push(e);

	let metaFailed = 0;
	if (opts.fetchMissingCharts) {
		const missingIds = [
			...new Set(
				displayed
					.filter(
						(e) =>
							!e.chart.isOffline &&
							!e.phiraChart &&
							e.chart.onlineChartId != null,
					)
					.map((e) => e.chart.onlineChartId!),
			),
		];
		if (missingIds.length) {
			try {
				const { charts: backfilled, failedChunks } =
					await opts.fetchMissingCharts(missingIds);
				metaFailed = failedChunks;
				if (backfilled.length) {
					const byId = new Map(backfilled.map((c) => [String(c.id), c]));
					for (const e of displayed) {
						const chart = byId.get(e.chart.id);
						if (!chart) continue;
						e.phiraChart = chart;
						if (!e.chart.badge) {
							e.rank = parseCommunityRank(e.chart.badge, chart.level);
						}
					}
					opts.onBackfillCharts?.(backfilled);
				}
			} catch {
				metaFailed = 1;
			}
		}
	}

	const phiraImgReqs: PhiraImageRequest[] = [];
	if (snapshot.user.avatar && isAllowedPhiraImageUrl(snapshot.user.avatar)) {
		phiraImgReqs.push({ url: snapshot.user.avatar, thumb: false });
	}
	const offlineCoverUrls: string[] = [];
	for (const e of displayed) {
		if (e.chart.isOffline) {
			if (e.chart.coverUrl && suonasiOfflineCoverKey(e.chart.coverUrl)) {
				offlineCoverUrls.push(e.chart.coverUrl);
			}
		} else {
			const url = phiraCoverForEntry(e);
			if (url) phiraImgReqs.push({ url, thumb: true });
		}
	}

	const [phiraImgs, offlineImgs] = await Promise.all([
		prefetchPhiraImages(phiraImgReqs, { ref: true }),
		prefetchSuonasiOfflineCovers(offlineCoverUrls, {
			ref: true,
			cachedOnly: suonasiCatalog.stale,
		}),
	]);
	const imagesFailed =
		phiraImgs.transientFailed + offlineImgs.transientFailed + metaFailed;

	const avatarSrc = snapshot.user.avatar
		? (phiraImgs.map.get(phiraImageKey(snapshot.user.avatar, false)) ?? "")
		: "";
	const background = chosenIll(catalog, notes.cardBackground, "blur");

	const coverFor = (entry: CommunityPlayEntry): string => {
		if (entry.chart.isOffline) {
			const offKey = suonasiOfflineCoverKey(entry.chart.coverUrl);
			if (offKey) {
				const got = offlineImgs.map.get(offKey);
				if (got) return got;
			}
			return catalog.fallbackIll;
		}
		const url = phiraCoverForEntry(entry);
		if (url) {
			const got = phiraImgs.map.get(phiraImageKey(url, true));
			if (got) return got;
		}
		return catalog.fallbackIll;
	};

	const phi: (CommunityRowItem | undefined)[] | undefined = phiEntries
		? phiEntries.map((entry, idx) =>
				entry
					? makeCommunityRow({
							entry,
							num: idx + 1,
							ill: coverFor(entry),
							suggest: { suggest: "无法推分" },
						})
					: undefined,
			)
		: undefined;

	const b19_list: CommunityRowItem[] = listEntries.map((entry, idx) =>
		makeCommunityRow({
			entry,
			num: idx + 1,
			ill: coverFor(entry),
			suggest: isMainB30
				? (pool.suggestById.get(entry.chart.id) ?? { suggest: "无法推分" })
				: { suggest: "无法推分" },
		}),
	);

	localizeSuggestFields(
		[...(phi ?? []), ...b19_list].filter((r): r is CommunityRowItem =>
			Boolean(r),
		),
		t,
	);

	const ratings = new Set<string>();
	for (const r of [...(phi ?? []), ...b19_list]) {
		if (r?.Rating) ratings.add(r.Rating);
	}
	const icons = [
		background,
		htmlImage(rt, "avatar/Introduction.png"),
		...[...ratings].map((r) => htmlImage(rt, `otherimg/${r}.png`)),
	];
	prefetchIlls(icons);

	const excludePhi = opts.stddevExcludeP3 ?? notes.stddevExcludeP3 === true;
	const analysisSlots = phi
		? getB30AnalysisRecords({ phi, b19_list })
		: b19_list.slice(0, 30).map((r, i) => ({
				id: r.id,
				rank: r.rank,
				rks: r.rks,
				kind: "best" as const,
				slot: `B${i + 1}`,
			}));
	const b30Analysis =
		notes.showB30Analysis !== false && nnum === 33 && analysisSlots.length
			? {
					histogram: buildRksHistogram(analysisSlots, undefined, {
						excludePhi: Boolean(phi && excludePhi),
					}),
					histogramPhiSlots: Boolean(phi),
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

	const stats = buildCommunityStats(allEntries);
	const gameuser = {
		avatar: "Introduction",
		avatarSrc,
		ChallengeMode: 0,
		ChallengeModeRank: 0,
		rks: pool.rks,
		data: "",
		PlayerId: rt.fCompute.convertRichText(
			snapshot.user.name || `#${snapshot.user.id}`,
		),
	};

	return {
		phira: true,
		phi,
		b19_list,
		Date: rt.fCompute.formatDate(snapshot.syncedAt),
		background,
		theme: notes.theme || "default",
		gameuser,
		stats,
		spInfo: modeLabel ? [modeLabel, ...chips] : chips,
		chips,
		locale,
		rksStddev: slotsStddev(analysisSlots, {
			excludePhi: Boolean(phi && excludePhi),
		}),
		b30Analysis,
		renderPartial: imagesFailed > 0,
		missing: [],
		externalMs: 0,
	};
}
