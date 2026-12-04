import type { ClientMessages } from "@/i18n/messages";
import { fill } from "@/phi/lib/card-i18n";
import { CARD_KINDS, CARD_PAGES, TOOL_PAGES } from "@/server/card-kinds";
import { CHANGELOG_EVENT } from "./changelog";
import { textsHref, timelineHref, viewHref } from "./files-view";
import { guessHref } from "./guess-view";
import { type NavGroup, navGroupsAt } from "./nav";
import { REVIEW_PATH, REVIEW_YEAR } from "./review-window";
import { looseFold } from "./song-search";

type NavId = NavGroup["items"][number]["id"];

export type FeatureId =
	| "bind"
	| "phiraBind"
	| "manual"
	| "migrate"
	| "saveGuide"
	| "status"
	| "mp"
	| "terms"
	| "privacy"
	| "login"
	| "whatsNew"
	| "taptap"
	| "discord"
	| "token"
	| "unbind"
	| "refresh"
	| "share"
	| "export"
	| "bypass"
	| "b30Table"
	| "b30Phone"
	| "historyTimeline"
	| "historySummary"
	| "practice"
	| "nearMisses"
	| "belowForm"
	| "tryNext"
	| "challengePicks"
	| "achievements"
	| "calendar"
	| "onThisDay"
	| "milestones"
	| "improvements"
	| "analysis"
	| "chartProfile"
	| "suitsYou"
	| "overTime"
	| "pgti"
	| "tagFormula"
	| "tagExample"
	| "pick"
	| "guessEar"
	| "guessPractice"
	| "guessEarPractice"
	| "leaderboard"
	| "unlocks"
	| "tips"
	| "avatars"
	| "credits"
	| "eras"
	| "threads"
	| "chapters"
	| "setting"
	| "releaseNotes"
	| "constantChanges";

export type SearchWordId = NavId | "account" | FeatureId;

type Gate = "player" | "account" | "guest";

export type Feature = {
	id: SearchWordId;
	href: string;
	name: string;
	where: string;
	words: readonly string[];
	gate?: Gate;
	nav?: boolean;
	event?: string;
};

export type FeatureMatch = { feature: Feature; lead: boolean };

type Copy = (m: ClientMessages) => string;

type Def = {
	href: string;
	name: Copy;
	where?: Copy;
	gate?: Gate;
	event?: string;
};

type PageName = Exclude<keyof ClientMessages["nav"], "groups">;

export const FEATURE_LIMIT = 6;
const LEAD_TIER = 1;
const CONTAINS_MIN = 2;
const NON_ASCII = /\P{ASCII}/u;
const WORD_GAP = /[\s()/·・:]+/u;
const WORD_LIST = /[,，、]/;

const on =
	(page: PageName): Copy =>
	(m) =>
		m.nav[page];

const layout =
	(kind: "b30" | "hisb30"): Copy =>
	(m) =>
		`${m.nav[kind]} · ${m.card.style}`;

const DEFS: Record<FeatureId, Def> = {
	bind: {
		href: "/me",
		gate: "player",
		name: (m) => m.bind.title,
		where: on("cards"),
	},
	phiraBind: {
		href: "/me/phira",
		gate: "player",
		name: (m) => m.phiraAccount.bindNav,
		where: on("phiraCards"),
	},
	manual: {
		href: "/me/manual",
		gate: "player",
		name: (m) => m.manual.title,
		where: on("cards"),
	},
	migrate: {
		href: "/account/migrate",
		gate: "account",
		name: (m) => m.migrate.title,
		where: on("account"),
	},
	saveGuide: { href: "/save-guide", name: (m) => m.saveGuide.title },
	status: { href: "/status", name: (m) => m.status.title },
	mp: { href: "/phira-mp", name: (m) => m.mp.title, where: on("phira") },
	terms: {
		href: "/tos",
		name: (m) => m.legal.terms,
		where: (m) => m.legal.nav,
	},
	privacy: {
		href: "/privacy",
		name: (m) => m.legal.privacy,
		where: (m) => m.legal.nav,
	},
	login: {
		href: "/login/taptap",
		gate: "guest",
		name: (m) => m.tapLogin.title,
	},
	whatsNew: { href: "", event: CHANGELOG_EVENT, name: (m) => m.notice.title },
	taptap: {
		href: "/account#taptap",
		gate: "account",
		name: (m) => m.account.taptap,
		where: on("account"),
	},
	discord: {
		href: "/account#discord",
		gate: "account",
		name: (m) => m.account.discord,
		where: on("account"),
	},
	token: {
		href: "/account#session-token",
		gate: "account",
		name: (m) => m.account.sessionToken,
		where: on("account"),
	},
	unbind: {
		href: "/account#session-token",
		gate: "account",
		name: (m) => m.bind.unbind,
		where: on("account"),
	},
	refresh: {
		href: "/me/b30",
		gate: "player",
		name: (m) => m.refresh.save,
		where: on("cards"),
	},
	share: {
		href: "/me/b30",
		gate: "player",
		name: (m) => m.share.menu,
		where: on("cards"),
	},
	export: {
		href: "/me/b30",
		gate: "player",
		name: (m) => m.search.names.export,
		where: on("cards"),
	},
	bypass: {
		href: "/me/b30",
		gate: "player",
		name: (m) => m.refresh.bypass,
		where: on("cards"),
	},
	b30Table: {
		href: "/me/b30?style=table",
		gate: "player",
		name: (m) => m.card.styleNames.table,
		where: layout("b30"),
	},
	b30Phone: {
		href: "/me/b30?style=portrait",
		gate: "player",
		name: (m) => m.card.styleNames.portrait,
		where: layout("b30"),
	},
	historyTimeline: {
		href: "/me/hisb30?style=timeline",
		gate: "player",
		name: (m) => m.card.styleNames.timeline,
		where: layout("hisb30"),
	},
	historySummary: {
		href: "/me/hisb30?style=summary",
		gate: "player",
		name: (m) => m.card.styleNames.summary,
		where: layout("hisb30"),
	},
	practice: {
		href: "/targets#practice",
		gate: "player",
		name: (m) => m.practice.title,
		where: on("targets"),
	},
	nearMisses: {
		href: "/targets#near-misses",
		gate: "player",
		name: (m) => m.nearMisses.title,
		where: on("targets"),
	},
	belowForm: {
		href: "/targets#below-form",
		gate: "player",
		name: (m) => m.formTargets.title,
		where: on("targets"),
	},
	tryNext: {
		href: "/targets#try-next",
		gate: "player",
		name: (m) => m.suggest.title,
		where: on("targets"),
	},
	challengePicks: {
		href: "/targets#challenge-picks",
		gate: "player",
		name: (m) => m.challengePicks.title,
		where: on("targets"),
	},
	achievements: {
		href: "/progress#achievements",
		gate: "player",
		name: (m) => m.achievements.title,
		where: on("progress"),
	},
	calendar: {
		href: "/trend#play-calendar",
		gate: "player",
		name: (m) => m.trend.calendar.title,
		where: on("trend"),
	},
	onThisDay: {
		href: "/trend#on-this-day",
		gate: "player",
		name: (m) => m.trend.onThisDay.title,
		where: on("trend"),
	},
	milestones: {
		href: "/trend#milestones",
		gate: "player",
		name: (m) => m.trend.milestones.title,
		where: on("trend"),
	},
	improvements: {
		href: "/trend#improvements",
		gate: "player",
		name: (m) => m.trend.improvedTitle,
		where: on("trend"),
	},
	analysis: {
		href: "/profile#pp-analysis-h",
		gate: "player",
		name: (m) => m.profile.analysisTitle,
		where: on("profile"),
	},
	chartProfile: {
		href: "/profile#pp-tags-h",
		gate: "player",
		name: (m) => m.profile.tagsTitle,
		where: on("profile"),
	},
	suitsYou: {
		href: "/profile#suits-you",
		gate: "player",
		name: (m) => m.difficultyTable.title,
		where: on("profile"),
	},
	overTime: {
		href: "/profile#pp-timeline",
		gate: "player",
		name: (m) => m.profile.timeline.title,
		where: on("profile"),
	},
	pgti: {
		href: "/profile#pgti",
		gate: "player",
		name: (m) => m.wrapped.pgti.title,
		where: on("profile"),
	},
	tagFormula: {
		href: "/tags#formula",
		name: (m) => m.tags.howTitle,
		where: on("tags"),
	},
	tagExample: {
		href: "/tags#example",
		name: (m) => m.tags.exampleTitle,
		where: on("tags"),
	},
	pick: {
		href: "/charts#pick",
		name: (m) => m.charts.pick,
		where: on("charts"),
	},
	guessEar: {
		href: guessHref("ear", true),
		name: (m) => m.guess.ear,
		where: on("guess"),
	},
	guessPractice: {
		href: guessHref("jacket", false),
		name: (m) => m.guess.practiceLabel,
		where: on("guess"),
	},
	guessEarPractice: {
		href: guessHref("ear", false),
		name: (m) => m.guess.earLabel,
		where: on("guess"),
	},
	leaderboard: {
		href: "/guess#leaderboard",
		name: (m) => m.guess.boardTitle,
		where: on("guess"),
	},
	unlocks: {
		href: viewHref("collection"),
		gate: "player",
		name: (m) => m.search.names.unlocks,
		where: on("collection"),
	},
	tips: {
		href: textsHref("tips"),
		name: (m) => m.search.texts.tips,
		where: on("texts"),
	},
	avatars: {
		href: textsHref("avatars"),
		name: (m) => m.search.names.avatars,
		where: on("texts"),
	},
	credits: {
		href: textsHref("credits"),
		name: (m) => m.search.names.credits,
		where: on("texts"),
	},
	eras: {
		href: timelineHref({ tab: "eras" }),
		name: (m) => m.search.names.eras,
		where: on("timeline"),
	},
	threads: {
		href: timelineHref({ tab: "threads" }),
		name: (m) => m.search.names.threads,
		where: on("timeline"),
	},
	chapters: {
		href: timelineHref({ tab: "chapters" }),
		name: (m) => m.search.names.chapters,
		where: on("timeline"),
	},
	setting: {
		href: timelineHref({ tab: "setting" }),
		name: (m) => m.search.names.setting,
		where: on("timeline"),
	},
	releaseNotes: {
		href: "/versions#vd-notes",
		name: (m) => m.versions.notesTitle,
		where: on("versions"),
	},
	constantChanges: {
		href: "/versions#vd-changed",
		name: (m) => m.versions.changedTitle,
		where: on("versions"),
	},
};

const PLAYER_PAGES: ReadonlySet<string> = new Set([
	...CARD_KINDS,
	"phiraCards",
	...CARD_PAGES.map((p) => p.id),
	...TOOL_PAGES.map((p) => p.id).filter((id) => id !== "tags"),
	"review",
]);

function wordsOf(raw: string): string[] {
	return raw
		.split(WORD_LIST)
		.map((word) => word.trim())
		.filter(Boolean);
}

function buildIndex(m: ClientMessages): Feature[] {
	const words = (id: SearchWordId) => wordsOf(m.search.words[id]);
	const page = (id: NavId, href: string, where: string): Feature => ({
		id,
		href,
		name: fill(m.nav[id], { year: REVIEW_YEAR }),
		where,
		words: words(id),
		nav: true,
		...(id === "save"
			? { gate: "account" as const }
			: PLAYER_PAGES.has(id)
				? { gate: "player" as const }
				: {}),
	});
	const out: Feature[] = navGroupsAt(null).flatMap((group) =>
		group.items.map((item) => page(item.id, item.href, m.nav.groups[group.id])),
	);
	out.push(page("review", REVIEW_PATH, m.nav.groups.scores));
	out.push({
		id: "account",
		href: "/account",
		name: m.nav.account,
		where: "",
		words: words("account"),
		gate: "account",
	});
	for (const [id, def] of Object.entries(DEFS) as [FeatureId, Def][]) {
		out.push({
			id,
			href: def.href,
			name: def.name(m),
			where: def.where?.(m) ?? "",
			words: words(id),
			...(def.gate ? { gate: def.gate } : {}),
			...(def.event ? { event: def.event } : {}),
		});
	}
	return out;
}

const indexes = new WeakMap<ClientMessages, readonly Feature[]>();

export function featureIndex(m: ClientMessages): readonly Feature[] {
	let index = indexes.get(m);
	if (!index) {
		index = buildIndex(m);
		indexes.set(m, index);
	}
	return index;
}

export function visibleFeatures(
	index: readonly Feature[],
	opts: { signedIn: boolean; nav: ReadonlySet<string> },
): Feature[] {
	return index.filter(
		(f) =>
			(!f.nav || opts.nav.has(f.id)) &&
			(f.gate !== "account" || opts.signedIn) &&
			(f.gate !== "guest" || !opts.signedIn),
	);
}

type Folded = { text: string; starts: string[] };

type Prepared = { name: Folded; words: Folded[]; where: string };

function wordStarts(text: string): string[] {
	const parts = text.normalize("NFKC").toLowerCase().split(WORD_GAP);
	const words = parts.filter(Boolean);
	return words.slice(1).map((_, i) => words.slice(i + 1).join(""));
}

function folded(text: string): Folded {
	return { text: looseFold(text), starts: wordStarts(text) };
}

const prepared = new WeakMap<Feature, Prepared>();

function prepare(f: Feature): Prepared {
	let p = prepared.get(f);
	if (!p) {
		p = {
			name: folded(f.name),
			words: f.words.map(folded),
			where: looseFold(f.where),
		};
		prepared.set(f, p);
	}
	return p;
}

type Kind = 0 | 1 | 2 | 3;

type Query = { text: string; unspaced: boolean; inside: boolean };

const NAME_TIERS = [0, 1, 2, 6] as const;
const WORD_TIERS = [3, 4, 5, 7] as const;
const WHERE_TIER = 8;

function kindOf(t: Folded, q: Query): Kind | undefined {
	if (t.text === q.text) return 0;
	if (t.text.startsWith(q.text)) return 1;
	if (t.starts.some((s) => s.startsWith(q.text))) return 2;
	if (q.inside && t.text.includes(q.text)) return q.unspaced ? 2 : 3;
	return;
}

function tierOf(p: Prepared, q: Query): number | undefined {
	const byName = kindOf(p.name, q);
	if (byName !== undefined) return NAME_TIERS[byName];
	let byWord: Kind | undefined;
	for (const word of p.words) {
		const kind = kindOf(word, q);
		if (kind !== undefined && (byWord === undefined || kind < byWord)) {
			byWord = kind;
		}
	}
	if (byWord !== undefined) return WORD_TIERS[byWord];
	return q.inside && p.where.includes(q.text) ? WHERE_TIER : undefined;
}

export function rankFeatures(
	list: readonly Feature[],
	query: string,
	limit = FEATURE_LIMIT,
): FeatureMatch[] {
	const text = looseFold(query);
	if (!text || limit <= 0) return [];
	const unspaced = NON_ASCII.test(text);
	const q: Query = {
		text,
		unspaced,
		inside: unspaced || text.length >= CONTAINS_MIN,
	};
	const found: { feature: Feature; tier: number }[] = [];
	for (const feature of list) {
		const tier = tierOf(prepare(feature), q);
		if (tier !== undefined) found.push({ feature, tier });
	}
	found.sort((a, b) => a.tier - b.tier);
	return found
		.slice(0, limit)
		.map(({ feature, tier }) => ({ feature, lead: tier <= LEAD_TIER }));
}
