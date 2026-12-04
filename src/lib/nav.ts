import { CARD_KINDS, CARD_PAGES, TOOL_PAGES } from "@/server/card-kinds";
import {
	REVIEW_PATH,
	type ReviewEnv,
	reviewLinked,
	reviewWindow,
} from "./review-window";

export type NavGroupId = "tools" | "scores" | "files";

type NavItemId =
	| (typeof CARD_KINDS)[number]
	| (typeof CARD_PAGES)[number]["id"]
	| (typeof TOOL_PAGES)[number]["id"]
	| "score"
	| "songs"
	| "charts"
	| "phira"
	| "phiraCards"
	| "guess"
	| "timing"
	| "tiers"
	| "compare"
	| "files"
	| "pv"
	| "collection"
	| "timeline"
	| "texts"
	| "versions"
	| "review"
	| "save";

type NavItem = { id: NavItemId; href: string; match: string[] };
export type NavGroup = { id: NavGroupId; items: NavItem[] };

const page = (id: NavItemId, href: string, match = [href]): NavItem => ({
	id,
	href,
	match,
});

const NAV_GROUPS: NavGroup[] = [
	{
		id: "tools",
		items: [
			page("score", "/score"),
			...TOOL_PAGES.map((p) => page(p.id, p.href)),
			page("songs", "/songs"),
			page("charts", "/charts"),
			page("phira", "/phira", ["/phira", "/phira-mp"]),
			page("guess", "/guess"),
			page("timing", "/timing"),
			page("tiers", "/tiers"),
			page("save", "/account/tunnels"),
		],
	},
	{
		id: "scores",
		items: [
			...CARD_KINDS.map((kind) => page(kind, `/me/${kind}`)),
			page("phiraCards", "/me/phira/b30", ["/me/phira"]),
			...CARD_PAGES.map((p) => page(p.id, p.href)),
			page("review", REVIEW_PATH),
			page("compare", "/compare"),
		],
	},
	{
		id: "files",
		items: [
			page("files", "/files", []),
			page("pv", "/files?view=pv", []),
			page("collection", "/files?view=collection", []),
			page("timeline", "/files?view=timeline", []),
			page("texts", "/files?view=texts", []),
			page("versions", "/versions"),
		],
	},
];

const WITHOUT_REVIEW: NavGroup[] = NAV_GROUPS.map((g) => ({
	...g,
	items: g.items.filter((item) => item.id !== "review"),
}));

export function navGroupsAt(
	now: number | null,
	env: ReviewEnv = {},
): NavGroup[] {
	return now !== null && reviewLinked(reviewWindow(now, env))
		? NAV_GROUPS
		: WITHOUT_REVIEW;
}

const GROUP_MATCH: Record<NavGroupId, string[]> = {
	tools: NAV_GROUPS[0]?.items.flatMap((i) => i.match) ?? [],
	scores: ["/me", ...(NAV_GROUPS[1]?.items.flatMap((i) => i.match) ?? [])],
	files: ["/files", "/versions"],
};

export function isHere(path: string, match: readonly string[]): boolean {
	return match.some((href) => path === href || path.startsWith(`${href}/`));
}

export function currentGroup(path: string): NavGroupId | undefined {
	return (Object.keys(GROUP_MATCH) as NavGroupId[]).find((id) =>
		isHere(path, GROUP_MATCH[id]),
	);
}
