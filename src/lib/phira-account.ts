export type PhiraStandardRank = "EZ" | "HD" | "IN" | "AT";
export type PhiraRank = PhiraStandardRank | "SP";

export type PhiraUser = {
	id: number;
	name: string;
	avatar: string | null;
	badges: string[];
	badgeNames: Record<string, string>;
	language: string;
	bio: string | null;
	exp: number;
	rks: number;
	roles: number;
	joined: string;
	lastLogin: string;
	banned?: boolean;
	followerCount?: number;
	followingCount?: number;
};

export type PhiraChart = {
	id: number;
	name: string;
	level: string;
	difficulty: number;
	charter: string;
	composer: string;
	illustrator: string;
	description: string | null;
	ranked: boolean;
	reviewed: boolean;
	stable: boolean;
	stableRequest: boolean;
	illustration: string;
	preview: string;
	file: string;
	uploader: number;
	tags: string[];
	rating: number | null;
	ratingCount: number | null;
	created: string;
	updated: string;
	chartUpdated: string;
};

export type PhiraRecord = {
	id: number;
	player: number;
	chart: number;
	score: number;
	/** 0..1 fraction from Phira API (multiply by 100 for percentage) */
	accuracy: number;
	perfect: number;
	good: number;
	bad: number;
	miss: number;
	speed: number;
	maxCombo: number;
	fullCombo: boolean;
	best: boolean;
	bestStd?: boolean;
	mods: number;
	time: string;
	std?: number | null;
	stdScore?: number | null;
};

export type PhiraPoolEntry = {
	record: number;
	chart: number;
	rks: number;
};

export type PhiraRecordPool = {
	rks: number;
	best: PhiraPoolEntry[];
	recent: PhiraPoolEntry[];
};

export type PhiraLdbItem = PhiraRecord & {
	rank: number;
};

export type PhiraSnapshot = {
	user: PhiraUser;
	pool: PhiraRecordPool;
	/** Records keyed by String(record.id) */
	records: Record<string, PhiraRecord>;
	/** Charts keyed by String(chart.id) */
	charts: Record<string, PhiraChart>;
	/** Latest /record?player={id} IDs, newest first */
	recentIds: number[];
	syncedAt: string;
	rev: string;
};

export type PhiraBindSummary = {
	id: number;
	name: string;
	rks: number;
	avatar: string | null;
	lastSynced?: string;
};

export type PhiraChartOption = {
	id: number;
	name: string;
	level: string;
	rank: PhiraRank;
	difficulty: number;
	charter: string;
	composer: string;
	score?: number;
	acc?: number;
	fc?: boolean;
	inPool?: "best" | "recent";
};

const MAX_PHIRA_ID = 2_147_483_647;

function parsePositiveId(raw: string): number | undefined {
	if (!/^\d{1,10}$/.test(raw)) return undefined;
	const n = Number(raw);
	return Number.isSafeInteger(n) && n >= 1 && n <= MAX_PHIRA_ID ? n : undefined;
}

const USER_URL_RE =
	/(?:^|https?:\/\/)(?:www\.)?(?:phira\.moe|phira\.5wyxi\.com)\/user\/(\d+)/i;
const CHART_URL_RE =
	/(?:^|https?:\/\/)(?:www\.)?(?:phira\.moe|phira\.5wyxi\.com)\/chart\/(\d+)/i;

export function parsePhiraUserInput(
	raw: string,
): { id: number } | { query: string } | null {
	const text = raw.trim();
	if (!text) return null;
	const direct = parsePositiveId(text.replace(/^#/, ""));
	if (direct != null) return { id: direct };
	const urlMatch = USER_URL_RE.exec(text);
	if (urlMatch?.[1]) {
		const id = parsePositiveId(urlMatch[1]);
		if (id != null) return { id };
	}
	return { query: text };
}

export function parsePhiraChartInput(
	raw: string,
): { id: number } | { query: string } | null {
	const text = raw.trim();
	if (!text) return null;
	const direct = parsePositiveId(text.replace(/^#/, ""));
	if (direct != null) return { id: direct };
	const urlMatch = CHART_URL_RE.exec(text);
	if (urlMatch?.[1]) {
		const id = parsePositiveId(urlMatch[1]);
		if (id != null) return { id };
	}
	return { query: text };
}

/** Matches Phira's FileRef::url_thumb logic in phira/src/client/model.rs */
export function phiraThumbUrl(url: string | null | undefined): string {
	const clean = url?.trim() ?? "";
	if (!clean) return "";
	if (clean.startsWith("https://phira.mivik.cn/")) {
		return `${clean}?imageView/0/w/347/h/200`;
	}
	if (
		clean.startsWith("https://files.phira.cn/") ||
		clean.startsWith("https://phira.5wyxi.com/files/")
	) {
		return clean.endsWith(".thumbnail") ? clean : `${clean}.thumbnail`;
	}
	return clean;
}

const STANDARD_RANKS = new Set<PhiraStandardRank>(["EZ", "HD", "IN", "AT"]);

export function parsePhiraRank(level: string | null | undefined): {
	rank: PhiraRank;
	label: string;
} {
	const text = (level ?? "").trim();
	const token = text
		.split(/\s+|Lv\.?/i)[0]
		?.replace(/[^A-Za-z0-9]/g, "")
		.toUpperCase();
	if (token && STANDARD_RANKS.has(token as PhiraStandardRank)) {
		return { rank: token as PhiraStandardRank, label: token };
	}
	const label = token && token.length <= 4 ? token : "SP";
	return { rank: "SP", label };
}

export function phiraStatsBucket(
	level: string | null | undefined,
	difficulty: number,
): PhiraStandardRank {
	const { rank } = parsePhiraRank(level);
	if (rank !== "SP") return rank;
	if (!Number.isFinite(difficulty) || difficulty < 8) return "EZ";
	if (difficulty < 13) return "HD";
	if (difficulty < 16) return "IN";
	return "AT";
}

/** Removes float32 artifacts (e.g. 15.300001 -> 15.3) while keeping real fractional values */
export function phiraRoundDifficulty(difficulty: number): number {
	if (!Number.isFinite(difficulty) || difficulty < 0) return 0;
	return Math.round(difficulty * 100) / 100;
}

export function phiraAccPercent(accuracy: number): number {
	if (!Number.isFinite(accuracy)) return 0;
	// Phira records store accuracy as 0..1; guard against already-percent inputs just in case
	const pct = accuracy <= 1.0001 ? accuracy * 100 : accuracy;
	return Math.max(0, Math.min(100, pct));
}

export function phiraRecordRks(accPercent: number, difficulty: number): number {
	if (!Number.isFinite(accPercent) || !Number.isFinite(difficulty)) return 0;
	if (accPercent >= 100) return difficulty;
	if (accPercent < 70) return 0;
	return ((accPercent - 55) / 45) ** 2 * difficulty;
}

export function phiraRating(score: number, fullCombo: boolean): string {
	if (score >= 1_000_000) return "phi";
	if (fullCombo) return "FC";
	if (score >= 960_000) return "V";
	if (score >= 920_000) return "S";
	if (score >= 880_000) return "A";
	if (score >= 820_000) return "B";
	if (score >= 700_000) return "C";
	return "F";
}

export function phiraBadgeLabels(
	user: Pick<PhiraUser, "badges" | "badgeNames">,
): string[] {
	const out: string[] = [];
	for (const id of user.badges ?? []) {
		const label = user.badgeNames?.[id]?.trim() || id.trim();
		if (label && !out.includes(label)) out.push(label);
	}
	return out;
}

export function phiraProfileUrl(id: number): string {
	return `https://phira.moe/user/${id}`;
}

export function phiraChartUrl(id: number): string {
	return `https://phira.moe/chart/${id}`;
}

/** Collects the player's best record per chart from a snapshot (preferring pool & higher score/acc) */
export function phiraBestRecordsByChart(
	snapshot: PhiraSnapshot,
): Map<number, { record: PhiraRecord; poolRks?: number }> {
	const poolRksByRec = new Map<number, number>();
	for (const e of [...snapshot.pool.best, ...snapshot.pool.recent]) {
		const prev = poolRksByRec.get(e.record);
		if (prev == null || e.rks > prev) poolRksByRec.set(e.record, e.rks);
	}
	const bestByChart = new Map<
		number,
		{ record: PhiraRecord; poolRks?: number }
	>();
	for (const rec of Object.values(snapshot.records)) {
		const poolRks = poolRksByRec.get(rec.id);
		const cur = bestByChart.get(rec.chart);
		if (!cur) {
			bestByChart.set(rec.chart, { record: rec, poolRks });
			continue;
		}
		const recBetter =
			rec.score > cur.record.score ||
			(rec.score === cur.record.score && rec.accuracy > cur.record.accuracy) ||
			(rec.score === cur.record.score &&
				rec.accuracy === cur.record.accuracy &&
				rec.fullCombo &&
				!cur.record.fullCombo);
		if (recBetter) {
			bestByChart.set(rec.chart, {
				record: rec,
				poolRks: poolRks ?? cur.poolRks,
			});
		} else if (
			poolRks != null &&
			(cur.poolRks == null || poolRks > cur.poolRks)
		) {
			bestByChart.set(rec.chart, { record: cur.record, poolRks });
		}
	}
	return bestByChart;
}

export function phiraChartOptionsFromSnapshot(
	snapshot: PhiraSnapshot,
): PhiraChartOption[] {
	const bestChartIds = new Set(snapshot.pool.best.map((e) => e.chart));
	const recentChartIds = new Set(snapshot.pool.recent.map((e) => e.chart));
	const bestByChart = phiraBestRecordsByChart(snapshot);

	const orderedIds: number[] = [];
	const seen = new Set<number>();
	const push = (id: number) => {
		if (seen.has(id) || !snapshot.charts[String(id)]) return;
		seen.add(id);
		orderedIds.push(id);
	};

	for (const e of snapshot.pool.best) push(e.chart);
	for (const e of snapshot.pool.recent) push(e.chart);
	for (const recId of snapshot.recentIds) {
		const rec = snapshot.records[String(recId)];
		if (rec) push(rec.chart);
	}
	const rest = Object.values(snapshot.charts)
		.filter((c) => !seen.has(c.id))
		.sort((a, b) => {
			const ra = bestByChart.get(a.id)?.record;
			const rb = bestByChart.get(b.id)?.record;
			const rksA = ra
				? phiraRecordRks(phiraAccPercent(ra.accuracy), a.difficulty)
				: 0;
			const rksB = rb
				? phiraRecordRks(phiraAccPercent(rb.accuracy), b.difficulty)
				: 0;
			if (rksB !== rksA) return rksB - rksA;
			return (rb?.score ?? 0) - (ra?.score ?? 0);
		});
	for (const c of rest) push(c.id);

	return orderedIds.map((id) => {
		const chart = snapshot.charts[String(id)]!;
		const rec = bestByChart.get(id)?.record;
		const inPool = bestChartIds.has(id)
			? "best"
			: recentChartIds.has(id)
				? "recent"
				: undefined;
		return {
			id: chart.id,
			name: chart.name,
			level: chart.level,
			rank: parsePhiraRank(chart.level).rank,
			difficulty: phiraRoundDifficulty(chart.difficulty),
			charter: chart.charter,
			composer: chart.composer,
			score: rec?.score,
			acc: rec ? phiraAccPercent(rec.accuracy) : undefined,
			fc: rec?.fullCombo,
			inPool,
		};
	});
}
