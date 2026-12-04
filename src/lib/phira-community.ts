import {
	type PhiraChart,
	type PhiraRank,
	type PhiraRecord,
	type PhiraUser,
	parsePhiraRank,
	phiraAccPercent,
	phiraRating,
	phiraRecordRks,
	phiraRoundDifficulty,
} from "@/lib/phira-account";
import { rksGoal, roundUp } from "@/phi/lib/targets";

export const PHIRA_COMMUNITY_KINDS = ["b30", "x30", "fc30"] as const;
export type PhiraCommunityKind = (typeof PHIRA_COMMUNITY_KINDS)[number];

export function isPhiraCommunityKind(v: string): v is PhiraCommunityKind {
	return (PHIRA_COMMUNITY_KINDS as readonly string[]).includes(v);
}

const MAX_PHIRA_ID = 2_147_483_647;
const COMMUNITY_PHI_SLOTS = 3;
const COMMUNITY_BEST_SLOTS = 27;
const COMMUNITY_TOTAL_SLOTS = COMMUNITY_PHI_SLOTS + COMMUNITY_BEST_SLOTS;

export type SuonasiChart = {
	id: string;
	name: string;
	difficulty: number | null;
	badge: string;
	coverUrl: string | null;
	onlineChartId: number | null;
	isOffline: boolean;
	updatedAt: string;
};

export type SuonasiCatalog = {
	revision: number;
	version: string;
	total: number;
	charts: SuonasiChart[];
	fetchedAt: string;
};

export type CommunityManualScore = {
	score: number;
	/** 0..100 percentage */
	accuracy: number;
	updatedAt: string;
};

export type CommunityManualStore = {
	phiraId: number;
	/** Keyed by Suonasi offline chart id; `null` explicitly hides an imported Suonasi manual score */
	scores: Record<string, CommunityManualScore | null>;
	updatedAt: string;
};

export type CommunitySuonasiManual = {
	score: number;
	/** 0..100 percentage */
	accuracy: number;
	playedAt?: string | null;
};

export type CommunitySnapshot = {
	user: PhiraUser;
	catalogRevision: number;
	catalogVersion: string;
	/** Best Phira record per online Suonasi chart ID (keyed by String(chartId)) */
	onlineRecords: Record<string, PhiraRecord>;
	/** Phira chart metadata for played online Suonasi charts (keyed by String(chartId)) */
	onlineCharts: Record<string, PhiraChart>;
	/** Read-only manual scores imported from Suonasi score history (keyed by chart_id) */
	suonasiManuals: Record<string, CommunitySuonasiManual>;
	scannedCharts: number;
	totalOnlineCharts: number;
	partial?: boolean;
	syncedAt: string;
	rev: string;
};

export type CommunityOfflineItem = {
	id: string;
	name: string;
	difficulty: number;
	badge: string;
	rank: PhiraRank;
	hasCover: boolean;
	hasPack: boolean;
	coverSrc?: string;
	score?: number;
	/** 0..100 percentage */
	accuracy?: number;
	source?: "local" | "suonasi";
};

export type CommunityPlayEntry = {
	chart: SuonasiChart;
	phiraChart?: PhiraChart;
	phiraRecord?: PhiraRecord;
	source: "phira" | "manual";
	rank: PhiraRank;
	difficulty: number;
	score: number;
	/** 0..100 percentage */
	acc: number;
	fullCombo: boolean;
	isPhi: boolean;
	rating: string;
	rks: number;
};

export type CommunityPushInfo = {
	suggest: string;
	suggestType?: number;
};

export type CommunityPoolResult = {
	entries: CommunityPlayEntry[];
	phi: (CommunityPlayEntry | undefined)[];
	best: CommunityPlayEntry[];
	rks: number;
	goal: number;
	suggestById: Map<string, CommunityPushInfo>;
};

export function parseSuonasiOnlineId(id: string): number | null {
	const text = id.trim();
	if (!/^[1-9]\d{0,9}$/.test(text)) return null;
	const n = Number(text);
	return Number.isSafeInteger(n) && n >= 1 && n <= MAX_PHIRA_ID ? n : null;
}

export function suonasiOfflineCoverPath(
	coverUrl: string | null | undefined,
): string | null {
	const raw = coverUrl?.trim() ?? "";
	if (!raw) return null;
	if (/^\/api\/bot\/v1\/offline-charts\/[^/?#]+\/cover$/.test(raw)) {
		return raw;
	}
	if (/^\/api\/v3\/offline-charts\/[^/?#]+\/cover$/.test(raw)) {
		return raw.replace("/api/v3/", "/api/bot/v1/");
	}
	return null;
}

export function suonasiOfflineDownloadPath(
	downloadUrl: string | null | undefined,
): string | null {
	const raw = downloadUrl?.trim() ?? "";
	if (!raw) return null;
	if (/^\/api\/bot\/v1\/offline-charts\/[^/?#]+\/download$/.test(raw)) {
		return raw;
	}
	if (/^\/api\/v3\/offline-charts\/[^/?#]+\/download$/.test(raw)) {
		return raw.replace("/api/v3/", "/api/bot/v1/");
	}
	return null;
}

const LEGACY_IMG_EXT = /\.(?:jpe?g|png|webp|gif)$/i;

/** Extracts the normalized stem from legacy Suonasi relative paths like `charts/SuddeИDeath/94169124.jpg` */
export function suonasiLegacyCoverStem(
	coverUrl: string | null | undefined,
): string | null {
	const raw = coverUrl?.trim() ?? "";
	if (!raw.startsWith("charts/") || raw.includes("..") || raw.includes("\0")) {
		return null;
	}
	const lastSlash = raw.lastIndexOf("/");
	const file = raw.slice(lastSlash + 1).trim();
	if (!file || !LEGACY_IMG_EXT.test(file)) return null;
	let decoded = file;
	try {
		decoded = decodeURIComponent(file);
	} catch {
		/* keep raw filename */
	}
	const stem = decoded.replace(LEGACY_IMG_EXT, "").trim().toLowerCase();
	return stem || null;
}

/** Canonical cache key for either a Suonasi API offline cover or a legacy R2-hosted cover */
export function suonasiOfflineCoverKey(
	coverUrl: string | null | undefined,
): string | null {
	const apiPath = suonasiOfflineCoverPath(coverUrl);
	if (apiPath) return apiPath;
	const stem = suonasiLegacyCoverStem(coverUrl);
	return stem ? `legacy:${stem}` : null;
}

export function parseCommunityRank(
	badge: string | null | undefined,
	phiraLevel?: string | null,
): PhiraRank {
	const cleanedBadge = (badge ?? "").replace(/[\r\n]+/g, " ").trim();
	if (cleanedBadge) {
		return parsePhiraRank(cleanedBadge).rank;
	}
	if (phiraLevel?.trim()) {
		return parsePhiraRank(phiraLevel).rank;
	}
	return "SP";
}

export function pickBetterPhiraRecord(
	a: PhiraRecord,
	b: PhiraRecord,
): PhiraRecord {
	const accA = phiraAccPercent(a.accuracy);
	const accB = phiraAccPercent(b.accuracy);
	if (accB !== accA) return accB > accA ? b : a;
	if (b.score !== a.score) return b.score > a.score ? b : a;
	if (b.fullCombo !== a.fullCombo) return b.fullCombo ? b : a;
	return b.id > a.id ? b : a;
}

export function normalizeManualScore(input: {
	score: unknown;
	accuracy: unknown;
}): { score: number; accuracy: number } | { error: string } {
	const score = Number(input.score);
	if (
		!Number.isFinite(score) ||
		!Number.isInteger(score) ||
		score < 0 ||
		score > 1_000_000
	) {
		return { error: "invalid_score" };
	}
	const acc = Number(input.accuracy);
	if (!Number.isFinite(acc) || acc < 0 || acc > 100) {
		return { error: "invalid_accuracy" };
	}
	const roundedAcc = Math.round(acc * 10_000) / 10_000;
	return { score, accuracy: roundedAcc };
}

export function effectiveManualForChart(
	chartId: string,
	phiraId: number,
	manualStore: CommunityManualStore | null | undefined,
	suonasiManuals: Record<string, CommunitySuonasiManual> | undefined,
): { score: number; accuracy: number; source: "local" | "suonasi" } | null {
	if (manualStore && manualStore.phiraId === phiraId) {
		if (Object.hasOwn(manualStore.scores, chartId)) {
			const entry = manualStore.scores[chartId];
			if (!entry) return null;
			return {
				score: entry.score,
				accuracy: entry.accuracy,
				source: "local",
			};
		}
	}
	const imported = suonasiManuals?.[chartId];
	if (!imported) return null;
	return {
		score: imported.score,
		accuracy: imported.accuracy,
		source: "suonasi",
	};
}

export function buildCommunityOfflineItems(
	catalog: SuonasiCatalog,
	phiraId: number,
	manualStore: CommunityManualStore | null | undefined,
	suonasiManuals: Record<string, CommunitySuonasiManual> | undefined,
): CommunityOfflineItem[] {
	return catalog.charts
		.filter((c) => c.isOffline && c.difficulty != null && c.difficulty > 0)
		.map((c) => {
			const eff = effectiveManualForChart(
				c.id,
				phiraId,
				manualStore,
				suonasiManuals,
			);
			const hasPack = suonasiOfflineCoverPath(c.coverUrl) !== null;
			return {
				id: c.id,
				name: c.name,
				difficulty: phiraRoundDifficulty(c.difficulty ?? 0),
				badge: c.badge.replace(/[\r\n]+/g, " ").trim(),
				rank: parseCommunityRank(c.badge),
				hasCover: hasPack || suonasiLegacyCoverStem(c.coverUrl) !== null,
				hasPack,
				...(eff
					? {
							score: eff.score,
							accuracy: eff.accuracy,
							source: eff.source,
						}
					: {}),
			};
		})
		.sort(
			(a, b) =>
				b.difficulty - a.difficulty ||
				a.name.localeCompare(b.name) ||
				a.id.localeCompare(b.id),
		);
}

/**
 * Resolves all playable entries strictly inside Suonasi's community catalog.
 * Charts not in `catalog.charts` or without a positive difficulty are excluded.
 */
export function resolveCommunityEntries(
	catalog: SuonasiCatalog,
	snapshot: CommunitySnapshot,
	manualStore?: CommunityManualStore | null,
): CommunityPlayEntry[] {
	const out: CommunityPlayEntry[] = [];
	for (const chart of catalog.charts) {
		const diff = phiraRoundDifficulty(chart.difficulty ?? 0);
		if (!(diff > 0)) continue;

		if (!chart.isOffline) {
			const rec = snapshot.onlineRecords[chart.id];
			if (!rec) continue;
			const phiraChart = snapshot.onlineCharts[chart.id];
			const acc = phiraAccPercent(rec.accuracy);
			const score = Math.round(rec.score);
			const isPhi = score >= 1_000_000 || acc >= 100;
			const rks = phiraRecordRks(acc, diff);
			out.push({
				chart,
				phiraChart,
				phiraRecord: rec,
				source: "phira",
				rank: parseCommunityRank(chart.badge, phiraChart?.level),
				difficulty: diff,
				score,
				acc,
				fullCombo: Boolean(rec.fullCombo),
				isPhi,
				rating: phiraRating(score, Boolean(rec.fullCombo)),
				rks,
			});
			continue;
		}

		const manual = effectiveManualForChart(
			chart.id,
			snapshot.user.id,
			manualStore,
			snapshot.suonasiManuals,
		);
		if (!manual) continue;
		const acc = Math.max(0, Math.min(100, manual.accuracy));
		const score = Math.max(0, Math.min(1_000_000, Math.round(manual.score)));
		const isPhi = score >= 1_000_000 || acc >= 100;
		const rks = phiraRecordRks(acc, diff);
		out.push({
			chart,
			source: "manual",
			rank: parseCommunityRank(chart.badge),
			difficulty: diff,
			score,
			acc,
			fullCombo: isPhi,
			isPhi,
			rating: phiraRating(score, isPhi),
			rks,
		});
	}
	return out;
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

function compareByRks(a: CommunityPlayEntry, b: CommunityPlayEntry): number {
	if (b.rks !== a.rks) return b.rks - a.rks;
	if (b.acc !== a.acc) return b.acc - a.acc;
	if (b.score !== a.score) return b.score - a.score;
	if (b.difficulty !== a.difficulty) return b.difficulty - a.difficulty;
	return a.chart.id < b.chart.id ? -1 : a.chart.id > b.chart.id ? 1 : 0;
}

/**
 * Computes Suonasi community RKS using the exact P3 + B27 / 30 formula
 * verified against Suonasi's live leaderboard, plus exact push suggestions.
 */
export function computeCommunityPool(
	entries: readonly CommunityPlayEntry[],
): CommunityPoolResult {
	const sorted = [...entries].sort(compareByRks);
	const phis = sorted.filter((e) => e.isPhi);
	const phi: (CommunityPlayEntry | undefined)[] = [phis[0], phis[1], phis[2]];
	const best = sorted.slice(0, COMMUNITY_BEST_SLOTS);

	let sum = 0;
	for (const p of phi) {
		if (p) sum += p.rks;
	}
	for (const b of best) {
		sum += b.rks;
	}
	const rks = sum / COMMUNITY_TOTAL_SLOTS;
	const goal = rksGoal(rks);
	const deltaSum = Math.max(0, goal * COMMUNITY_TOTAL_SLOTS - sum);

	const inBest = new Set(best.map((e) => e.chart.id));
	const inPhi = new Set(
		phi
			.filter((e): e is CommunityPlayEntry => Boolean(e))
			.map((e) => e.chart.id),
	);
	const floorBest =
		best.length < COMMUNITY_BEST_SLOTS ? 0 : (best.at(-1)?.rks ?? 0);
	const phiCount = phi.filter(Boolean).length;
	const floorPhi =
		phiCount < COMMUNITY_PHI_SLOTS
			? 0
			: Math.min(
					...phi
						.filter((e): e is CommunityPlayEntry => Boolean(e))
						.map((e) => e.rks),
				);

	const suggestById = new Map<string, CommunityPushInfo>();
	for (const e of sorted) {
		if (e.acc >= 100 || !(e.difficulty > 0) || !(deltaSum > 0)) {
			suggestById.set(e.chart.id, { suggest: "无法推分" });
			continue;
		}
		const baseBest = inBest.has(e.chart.id) ? e.rks : floorBest;
		const targetBestRks = baseBest + deltaSum;
		let neededAcc: number | undefined;

		if (targetBestRks <= e.difficulty + 1e-9) {
			const acc = accForTargetRks(targetBestRks, e.difficulty);
			if (Number.isFinite(acc) && acc <= 100 + 1e-6) {
				neededAcc = Math.min(100, roundUp(Math.max(acc, e.acc + 0.01), 2));
			}
		}

		// Getting AP (100%) can gain both in B27 and by entering P3
		if (neededAcc === undefined) {
			const bestGain = Math.max(0, e.difficulty - baseBest);
			const phiGain = inPhi.has(e.chart.id)
				? 0
				: Math.max(0, e.difficulty - floorPhi);
			if (bestGain + phiGain + 1e-9 >= deltaSum) {
				neededAcc = 100;
			}
		}

		if (neededAcc === undefined) {
			suggestById.set(e.chart.id, { suggest: "无法推分" });
		} else {
			suggestById.set(e.chart.id, {
				suggest: `${neededAcc.toFixed(2)}%`,
				suggestType: pushTypeFor(neededAcc),
			});
		}
	}

	return {
		entries: sorted,
		phi,
		best,
		rks,
		goal,
		suggestById,
	};
}

export function filterCommunityFc30(
	entries: readonly CommunityPlayEntry[],
): CommunityPlayEntry[] {
	return entries
		.filter((e) => e.source === "phira" && e.fullCombo && e.score < 1_000_000)
		.sort(compareByRks);
}

export function filterCommunityX30(
	entries: readonly CommunityPlayEntry[],
): CommunityPlayEntry[] {
	return entries
		.filter(
			(e) =>
				e.source === "phira" &&
				e.phiraRecord != null &&
				e.phiraRecord.good === 1 &&
				e.phiraRecord.bad === 0 &&
				e.phiraRecord.miss === 0,
		)
		.sort(compareByRks);
}

export function manualStoreDigestInput(
	phiraId: number,
	manualStore: CommunityManualStore | null | undefined,
): string {
	if (!manualStore || manualStore.phiraId !== phiraId) return "";
	return Object.entries(manualStore.scores)
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.map(([id, val]) =>
			val ? `${id}:${val.score}:${val.accuracy}` : `${id}:null`,
		)
		.join("|");
}
