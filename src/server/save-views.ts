import { type Achievement, achievementsOf } from "@/lib/achievements";
import { type ChallengePick, challengePicks } from "@/lib/challenge-picks";
import { type ChartStatus, chartStatus } from "@/lib/chart-status";
import { type FormTarget, formTargets } from "@/lib/form-targets";
import { type Milestones, milestonesOf } from "@/lib/milestones";
import {
	type NearAp,
	type NearBreak,
	type NearRecord,
	nearMisses,
} from "@/lib/near-misses";
import {
	type OnThisDay,
	onThisDay,
	type PlayCalendar,
	playCalendar,
} from "@/lib/play-calendar";
import {
	PRACTICE_MAX,
	type PracticeItem,
	practiceKey,
	practiceReached,
} from "@/lib/practice-list";
import { type SimilarIndex, suggestFrom } from "@/lib/similar";
import type { TagVotes } from "@/phi/lib/chart-tag-votes";
import { LEVEL, type LevelKind } from "@/phi/lib/const";
import { getInfo } from "@/phi/lib/get-info";
import { isLevelKind } from "@/phi/lib/manual-score";
import type { Save } from "@/phi/lib/save";
import { openHistory, type SaveHistory } from "@/phi/lib/save-history";
import {
	type SimBaseRecord,
	type SimEdit,
	simulate,
} from "@/phi/lib/simulation";
import { profileRecordsOf } from "@/phi/lib/tag-profile";
import {
	roundUp,
	type TargetChart,
	type TargetRow,
	type TargetSet,
	targetsFor,
} from "@/phi/lib/targets";
import type { ChartSummary } from "./charts";
import { simBaseOf } from "./simulation";

export type SongNames = Record<string, string>;

export type TargetsView = {
	rks: number;
	goal: number;
	rows: TargetRow[];
	stuck: number;
	songs: SongNames;
};

export type ProgressRow = [
	id: string,
	rank: LevelKind,
	constant: number,
	status: ChartStatus,
	acc: number,
	score: number,
];

export type ProgressView = { rows: ProgressRow[]; songs: SongNames };

export type TrendPoint = [t: number, rks: number];
export type TrendEvent = {
	id: string;
	rank: string;
	t: number;
	before: { acc: number; score: number } | null;
	after: { acc: number; score: number; fc: boolean };
};
export type TrendView = {
	points: TrendPoint[];
	events: TrendEvent[];
	milestones: Milestones;
	songs: SongNames;
	calendar: PlayCalendar;
	onThisDay: OnThisDay[];
};

const EVENTS_MAX = 300;

function catalogCharts(list: readonly ChartSummary[]): TargetChart[] {
	const out: TargetChart[] = [];
	for (const song of list) {
		for (const rank of LEVEL) {
			const cell = song.charts[rank];
			if (cell && cell[0] > 0)
				out.push({ id: song.id, rank, difficulty: cell[0] });
		}
	}
	return out;
}

function namesFor(
	list: readonly ChartSummary[],
	ids: Iterable<string>,
): SongNames {
	const byId = new Map(list.map((s) => [s.id, s.song] as const));
	const out: SongNames = {};
	for (const id of ids) out[id] = byId.get(id) ?? id.replace(/\.0$/, "");
	return out;
}

export function targetSetOf(
	save: Save,
	list: readonly ChartSummary[],
): TargetSet {
	const { base } = simBaseOf({ save, token: "" });
	return targetsFor(base.records, catalogCharts(list));
}

export function targetsView(
	save: Save,
	list: readonly ChartSummary[],
	set: TargetSet = targetSetOf(save, list),
): TargetsView {
	const rows: TargetRow[] = [];
	let stuck = 0;
	for (const t of set.targets) {
		if (t.need == null) {
			if (t.acc != null) stuck++;
			continue;
		}
		rows.push({
			id: t.id,
			rank: t.rank,
			c: t.difficulty,
			acc: t.acc,
			need: roundUp(t.need, 4),
			ap: t.viaAp,
			gain: Number(t.apGain.toFixed(4)),
		});
	}
	return {
		rks: set.rks,
		goal: set.goal,
		rows,
		stuck,
		songs: namesFor(
			list,
			rows.map((r) => r.id),
		),
	};
}

type NearApRow = NearAp & { gain: number | null };

export type NearMissesView = {
	ap: NearApRow[];
	breaks: NearBreak[];
	songs: SongNames;
};

export function nearMissesView(
	save: Save,
	list: readonly ChartSummary[],
	set: TargetSet = targetSetOf(save, list),
): NearMissesView {
	const cells = new Map(list.map((s) => [s.id, s.charts] as const));
	const records: NearRecord[] = [];
	for (const r of save.getRecord()) {
		if (!isLevelKind(r.rank)) continue;
		const cell = cells.get(r.id)?.[r.rank];
		if (!cell || !(cell[0] > 0)) continue;
		records.push({
			id: r.id,
			rank: r.rank,
			c: cell[0],
			score: r.score,
			acc: r.acc,
			fc: r.fc,
			notes: cell[1],
		});
	}
	const found = nearMisses(records);
	const gains = new Map(
		set.targets.map((t) => [practiceKey(t.id, t.rank), t.apGain] as const),
	);
	const ap = found.ap.map((row) => {
		const gain = gains.get(practiceKey(row.id, row.rank));
		return { ...row, gain: gain == null ? null : Number(gain.toFixed(4)) };
	});
	return {
		ap,
		breaks: found.breaks,
		songs: namesFor(
			list,
			[...ap, ...found.breaks].map((r) => r.id),
		),
	};
}

type PracticeRow = PracticeItem & {
	c: number | null;
	acc: number | null;
	fc: boolean;
	ap: boolean;
	done: boolean;
};

export type PracticeView = {
	rows: PracticeRow[];
	songs: SongNames;
	max: number;
	projected: {
		before: number;
		after: number;
		delta: number;
		counted: number;
	} | null;
};

export function practiceView(
	save: Save,
	items: readonly PracticeItem[],
	list: readonly ChartSummary[],
): PracticeView {
	const allRecords = save.getRecord();
	const records = new Map(
		allRecords.map((r) => [practiceKey(r.id, r.rank), r] as const),
	);
	const byId = new Map(list.map((s) => [s.id, s] as const));
	const rows: PracticeRow[] = items.map((item) => {
		const rec = records.get(practiceKey(item.id, item.rank));
		return {
			...item,
			c: byId.get(item.id)?.charts[item.rank]?.[0] ?? null,
			acc: rec ? Number(rec.acc.toFixed(4)) : null,
			fc: Boolean(rec?.fc),
			ap: (rec?.score ?? 0) >= 1_000_000,
			done: practiceReached(item, rec),
		};
	});
	rows.sort((a, b) => Number(a.done) - Number(b.done) || b.at - a.at);
	let projected: PracticeView["projected"] = null;
	const openEdits: SimEdit[] = [];
	const diffs = new Map<string, number>();
	for (const row of rows) {
		if (row.done || row.c == null || !(row.c > 0)) continue;
		if (row.goal === "ap") {
			openEdits.push({
				id: row.id,
				rank: row.rank,
				acc: "100",
				score: "1000000",
			});
			diffs.set(`${row.id}\0${row.rank}`, row.c);
		} else if (row.goal === "acc" && row.value != null) {
			openEdits.push({
				id: row.id,
				rank: row.rank,
				acc: row.value.toFixed(2),
			});
			diffs.set(`${row.id}\0${row.rank}`, row.c);
		}
	}
	if (openEdits.length) {
		const baseRecords: SimBaseRecord[] = [];
		for (const r of allRecords) {
			if (
				!isLevelKind(r.rank) ||
				!Number.isFinite(r.acc) ||
				!(r.difficulty > 0)
			)
				continue;
			baseRecords.push([r.id, r.rank, r.acc, r.difficulty, r.score]);
		}
		const sim = simulate(baseRecords, openEdits, (id, rank) =>
			diffs.get(`${id}\0${rank}`),
		);
		projected = {
			before: sim.before,
			after: sim.after,
			delta: sim.delta,
			counted: openEdits.length,
		};
	}
	return {
		rows,
		songs: namesFor(
			list,
			rows.map((r) => r.id),
		),
		max: PRACTICE_MAX,
		projected,
	};
}

type SuggestionRow = {
	id: string;
	rank: string;
	c: number;
	seed: { id: string; rank: string };
};

export type SuggestionsView = {
	basis: "ap" | "fc" | "best";
	rows: SuggestionRow[];
	songs: SongNames;
};

const SEEDS_MAX = 30;
const SEEDS_MIN = 5;
const SUGGEST_MAX = 10;

export function suggestionsView(
	save: Save,
	index: SimilarIndex,
	list: readonly ChartSummary[],
): SuggestionsView {
	const played = save.getRecord().filter((r) => r.score > 0);
	const byConstant = (rows: typeof played) =>
		[...rows].sort((a, b) => b.difficulty - a.difficulty).slice(0, SEEDS_MAX);
	const ap = played.filter((r) => r.score >= 1_000_000);
	const fc = played.filter((r) => r.fc || r.score >= 1_000_000);
	const basis: SuggestionsView["basis"] =
		ap.length >= SEEDS_MIN ? "ap" : fc.length >= SEEDS_MIN ? "fc" : "best";
	const seeds =
		basis === "ap"
			? byConstant(ap)
			: basis === "fc"
				? byConstant(fc)
				: [...played].sort((a, b) => b.rks - a.rks).slice(0, SEEDS_MAX);
	const done = new Set(played.map((r) => `${r.id}:${r.rank}`));
	const rows = suggestFrom(
		index,
		seeds.map((r) => ({ id: r.id, rank: r.rank })),
		(f) => !done.has(`${f.id}:${f.rank}`),
		SUGGEST_MAX,
	).map((s) => ({ id: s.id, rank: s.rank, c: s.c, seed: s.seed }));
	return {
		basis,
		rows,
		songs: namesFor(list, new Set(rows.flatMap((r) => [r.id, r.seed.id]))),
	};
}

export type FormTargetsView = { rows: FormTarget[]; songs: SongNames };

export function formTargetsView(
	save: Save,
	list: readonly ChartSummary[],
	votes: TagVotes,
): FormTargetsView {
	const rows = formTargets(profileRecordsOf(save.gameRecord), votes);
	return {
		rows,
		songs: namesFor(
			list,
			rows.map((r) => r.id),
		),
	};
}

export function progressView(
	save: Save,
	list: readonly ChartSummary[],
): ProgressView {
	const rows: ProgressRow[] = [];
	for (const song of list) {
		const records = save.gameRecord[song.id];
		LEVEL.forEach((rank, i) => {
			const cell = song.charts[rank];
			if (!cell || !(cell[0] > 0)) return;
			const rec = records?.[i];
			rows.push([
				song.id,
				rank,
				cell[0],
				chartStatus(rec),
				rec ? Number(rec.acc.toFixed(4)) : 0,
				rec?.score ?? 0,
			]);
		});
	}
	return {
		rows,
		songs: namesFor(list, new Set(rows.map((r) => r[0]))),
	};
}

export function achievementsView(
	save: Save,
	list: readonly ChartSummary[],
): Achievement[] {
	const chapterOf = new Map<string, string>();
	const charts = progressView(save, list).rows.map(([id, , c, status, acc]) => {
		let chapter = chapterOf.get(id);
		if (chapter === undefined) {
			const raw = getInfo.raw(id)?.chapter;
			chapter = raw && raw !== "--" ? raw : "";
			chapterOf.set(id, chapter);
		}
		return { id, c, status, acc, chapter };
	});
	const rks = save.saveInfo.summary?.rankingScore;
	return achievementsOf({
		charts,
		rks: typeof rks === "number" ? rks : null,
		challenge: Number(save.saveInfo.summary?.challengeModeRank) || 0,
		best: save
			.getRecord()
			.slice(0, 27)
			.map((r) => r.acc),
	});
}

export function trendPoints(
	history: Pick<SaveHistory, "rks">,
	now?: { t: number; rks: number },
): TrendPoint[] {
	const points: TrendPoint[] = [];
	for (const item of history.rks) {
		const t = new Date(item.date).getTime();
		if (Number.isFinite(t) && Number.isFinite(item.value)) {
			points.push([t, item.value]);
		}
	}
	if (now && Number.isFinite(now.t) && !points.some(([t]) => t === now.t)) {
		points.push([now.t, now.rks]);
	}
	points.sort((a, b) => a[0] - b[0]);
	return points;
}

export function trendEvents(
	history: Pick<SaveHistory, "scoreHistory">,
	max = EVENTS_MAX,
): TrendEvent[] {
	const events: TrendEvent[] = [];
	for (const [id, levels] of Object.entries(history.scoreHistory)) {
		for (const [rank, list] of Object.entries(levels ?? {})) {
			if (!list?.length) continue;
			const opened = list
				.map(openHistory)
				.filter((h) => Number.isFinite(h.date.getTime()))
				.sort((a, b) => a.date.getTime() - b.date.getTime());
			opened.forEach((cur, i) => {
				const prev = opened[i - 1];
				events.push({
					id,
					rank,
					t: cur.date.getTime(),
					before: prev ? { acc: prev.acc, score: prev.score } : null,
					after: { acc: cur.acc, score: cur.score, fc: cur.fc },
				});
			});
		}
	}
	events.sort((a, b) => b.t - a.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	return events.slice(0, max);
}

export function trendView(
	save: Save,
	history: Pick<SaveHistory, "rks" | "scoreHistory">,
	list: readonly ChartSummary[],
	now: number = Date.now(),
): TrendView {
	const modified = save.saveInfo.modifiedAt?.iso;
	const rks = save.saveInfo.summary?.rankingScore;
	const points = trendPoints(
		history,
		modified && typeof rks === "number"
			? { t: new Date(modified).getTime(), rks }
			: undefined,
	);
	const events = trendEvents(history);
	const byId = new Map(list.map((song) => [song.id, song] as const));
	const milestones = milestonesOf(
		history.rks,
		history.scoreHistory,
		(id, rank) => byId.get(id)?.charts[rank as LevelKind]?.[0],
	);
	return {
		points,
		events,
		milestones,
		songs: namesFor(
			list,
			new Set([
				...events.map((e) => e.id),
				...milestones.items.flatMap((m) => ("id" in m ? [m.id] : [])),
			]),
		),
		calendar: playCalendar(history.scoreHistory, now),
		onThisDay: onThisDay(history.scoreHistory, history.rks, now),
	};
}

export type ChallengeView = {
	now: { color: number; sum: number } | null;
	rows: ChallengePick[];
	songs: SongNames;
};

export function challengeView(
	save: Save,
	list: readonly ChartSummary[],
): ChallengeView {
	const rows = challengePicks(save.getRecord().filter((r) => r.score > 0));
	const rank = Number(save.saveInfo.summary?.challengeModeRank) || 0;
	const color = Math.floor(rank / 100);
	return {
		now: color > 0 ? { color, sum: rank % 100 } : null,
		rows,
		songs: namesFor(
			list,
			new Set(rows.flatMap((r) => r.charts.map((c) => c.id))),
		),
	};
}
