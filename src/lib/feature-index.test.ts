import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ja } from "@/i18n/ja-messages";
import { type ClientMessages, en } from "@/i18n/messages";
import { zh } from "@/i18n/zh-messages";
import {
	FEATURE_LIMIT,
	featureIndex,
	rankFeatures,
	type SearchWordId,
	visibleFeatures,
} from "./feature-index";
import { navGroupsAt } from "./nav";
import { recapYear } from "./review-window";
import { rankSongs } from "./song-search";

const SRC = fileURLToPath(new URL("..", import.meta.url));
const PAGES = join(SRC, "app", "[locale]");
const CATALOGS = { en, zh, ja };
const NAV: ReadonlySet<string> = new Set(
	navGroupsAt(null).flatMap((g) => g.items.map((item) => item.id)),
);
const IMPORT = /(?:import|export)\s[^;]*?from\s+"([^"]+)"/g;

const everything = (m: ClientMessages) =>
	visibleFeatures(featureIndex(m), {
		signedIn: true,
		nav: new Set([...NAV, "review"]),
	});

const first = (m: ClientMessages, query: string) =>
	rankFeatures(everything(m), query)[0];

function pageRoutes(dir = PAGES, at: string[] = []): string[][] {
	const out: string[][] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.isDirectory()) {
			out.push(...pageRoutes(join(dir, entry.name), [...at, entry.name]));
		} else if (entry.name === "page.tsx") out.push(at);
	}
	return out;
}

const dynamic = (segment: string) => segment.startsWith("[");

const ROUTES = pageRoutes()
	.filter((route) => !route.some((s) => s.startsWith("[...")))
	.sort((a, b) => a.filter(dynamic).length - b.filter(dynamic).length);

function routeOf(path: string): string[] | undefined {
	const parts = path.split("/").filter(Boolean);
	return ROUTES.find(
		(route) =>
			route.length === parts.length &&
			route.every((s, i) => {
				const part = parts[i] ?? "";
				if (!dynamic(s)) return s === part;
				return i > 0 || recapYear(part) !== null;
			}),
	);
}

function resolve(from: string, spec: string): string | undefined {
	const base = spec.startsWith("@/")
		? join(SRC, spec.slice(2))
		: spec.startsWith(".")
			? join(dirname(from), spec)
			: undefined;
	if (!base) return;
	for (const ext of ["", ".tsx", ".ts", "/index.tsx", "/index.ts"]) {
		const file = base + ext;
		if (existsSync(file) && statSync(file).isFile()) return file;
	}
	return;
}

function pageSource(route: string[]): string {
	const seen = new Set<string>();
	const queue = [join(PAGES, ...route, "page.tsx")];
	let text = "";
	while (queue.length) {
		const file = queue.pop()!;
		if (seen.has(file)) continue;
		seen.add(file);
		const src = readFileSync(file, "utf8");
		text += src;
		for (const [, spec = ""] of src.matchAll(IMPORT)) {
			const next = resolve(file, spec);
			if (next && /\.tsx?$/.test(next)) queue.push(next);
		}
	}
	return text;
}

test("the index has no duplicate ids", () => {
	for (const [locale, m] of Object.entries(CATALOGS)) {
		const ids = featureIndex(m).map((f) => f.id);
		assert.deepEqual(
			ids.filter((id, i) => ids.indexOf(id) !== i),
			[],
			locale,
		);
	}
});

test("every entry has a name and search words in en, zh and ja", () => {
	const ids = featureIndex(en)
		.map((f) => f.id)
		.sort();
	for (const [locale, m] of Object.entries(CATALOGS)) {
		assert.deepEqual(Object.keys(m.search.words).sort(), ids, locale);
		for (const f of featureIndex(m)) {
			assert.ok(f.name.trim(), `${locale} ${f.id} has no name`);
			assert.ok(!f.name.includes("{"), `${locale} ${f.id}: ${f.name}`);
			assert.ok(f.words.length > 0, `${locale} ${f.id} has no words`);
		}
	}
});

test("the index is built once per language", () => {
	assert.equal(featureIndex(en), featureIndex(en));
	assert.notEqual(featureIndex(en), featureIndex(zh));
});

test("every link is a real page and every anchor is on that page", () => {
	for (const f of featureIndex(en)) {
		if (f.event) {
			assert.equal(f.href, "", f.id);
			continue;
		}
		const url = new URL(f.href, "https://example.test");
		assert.equal(`${url.pathname}${url.search}${url.hash}`, f.href, f.id);
		const route = routeOf(url.pathname);
		assert.ok(route, `${f.id}: ${url.pathname} is not a page`);
		if (url.hash) {
			const id = url.hash.slice(1);
			assert.ok(
				pageSource(route).includes(`id="${id}"`),
				`${f.id}: no element with id "${id}" on ${url.pathname}`,
			);
		}
	}
});

test("Account entries need a sign-in, the sign-in page goes once signed in, and the recap follows its window", () => {
	const index = featureIndex(en);
	const out = new Set(
		visibleFeatures(index, { signedIn: false, nav: NAV }).map((f) => f.id),
	);
	for (const f of index) {
		if (f.href.startsWith("/account")) assert.ok(!out.has(f.id), f.id);
	}
	assert.ok(out.has("b30") && out.has("targets") && out.has("login"));
	assert.ok(!out.has("review"));
	const signedIn = new Set(everything(en).map((f) => f.id));
	for (const id of ["account", "migrate", "unbind", "review"] as const) {
		assert.ok(signedIn.has(id), id);
	}
	assert.ok(!signedIn.has("login"));
});

test("English queries find the feature they name", () => {
	const cases: [string, SearchWordId][] = [
		["manual", "manual"],
		["unbind", "unbind"],
		["bind", "bind"],
		["move save", "migrate"],
		["status", "status"],
		["what's new", "whatsNew"],
		["practice", "practice"],
		["achievement", "achievements"],
		["calendar", "calendar"],
		["near miss", "nearMisses"],
		["by ear", "guessEar"],
		["share", "share"],
		["export", "export"],
		["badge", "share"],
		["multiplayer", "mp"],
		["privacy", "privacy"],
		["refresh", "refresh"],
		["best 30", "b30"],
		["rks", "b30"],
		["B30", "b30"],
		["Recap", "review"],
		["target", "targets"],
	];
	for (const [query, id] of cases) {
		assert.equal(first(en, query)?.feature.id, id, query);
	}
});

test("Chinese and Japanese queries find the feature they name", () => {
	const cases: [ClientMessages, string, SearchWordId][] = [
		[zh, "手动", "manual"],
		[zh, "解绑", "unbind"],
		[zh, "迁移存档", "migrate"],
		[zh, "成就", "achievements"],
		[zh, "状态", "status"],
		[zh, "只差一点", "nearMisses"],
		[ja, "手動", "manual"],
		[ja, "連携解除", "unbind"],
		[ja, "引き継ぎ", "migrate"],
		[ja, "実績", "achievements"],
		[ja, "ステータス", "status"],
		[ja, "あと一歩", "nearMisses"],
	];
	for (const [m, query, id] of cases) {
		assert.equal(first(m, query)?.feature.id, id, query);
	}
});

test("a name match goes before the songs and a search-word match after them", () => {
	assert.equal(first(en, "manual")?.lead, true);
	assert.equal(first(en, "Near misses")?.lead, true);
	assert.equal(first(en, "rks")?.lead, false);
	assert.equal(first(en, "badge")?.lead, false);
	assert.equal(first(zh, "解绑")?.lead, true);
});

test("matching folds case, width and spaces, needs no spaces in CJK, and is never fuzzy", () => {
	assert.equal(first(en, "  NEAR   MISSES ")?.feature.id, "nearMisses");
	assert.equal(first(en, "ｓｔａｔｕｓ")?.feature.id, "status");
	assert.equal(first(zh, "录入成绩")?.feature.id, "manual");
	assert.equal(rankFeatures(everything(en), "acheivments").length, 0);
	assert.equal(rankFeatures(everything(en), "").length, 0);
	for (const hit of rankFeatures(everything(en), "x")) {
		const starts = [hit.feature.name, ...hit.feature.words].some((text) =>
			text
				.toLowerCase()
				.split(/\s+/)
				.some((word) => word.startsWith("x")),
		);
		assert.ok(starts, hit.feature.id);
	}
});

test("name start beats word start beats a match inside a word, and at most six are shown", () => {
	const ap = rankFeatures(everything(en), "ap").map((f) => f.feature.id);
	assert.equal(ap[0], "ap30");
	assert.equal(ap[1], "progress");
	assert.ok(ap.indexOf("nearMisses") < ap.indexOf("taptap"), ap.join());
	const ids = rankFeatures(everything(en), "b").map((f) => f.feature.id);
	assert.equal(ids[0], "b30");
	assert.equal(first(en, "calendar")?.feature.id, "calendar");
	for (const query of ["s", "a", "set", "个", "の"]) {
		assert.ok(rankFeatures(everything(en), query).length <= FEATURE_LIMIT);
		assert.ok(rankFeatures(everything(ja), query).length <= FEATURE_LIMIT);
	}
});

test("a song title still ranks the song first", () => {
	const songs = [
		{
			id: "Rrharil.TeamGrimoire.0",
			song: "Rrhar'il",
			composer: "Team Grimoire",
		},
		{ id: "Igallta.SeURa.0", song: "Igallta", composer: "Se-U-Ra" },
		{
			id: "DESTRUCTION321.Normal1zer.0",
			song: "DESTRUCTION 3,2,1",
			composer: "Normal1zer vs. 歌愛ユキ",
		},
	];
	for (const [m, query, id] of [
		[en, "Rrhar'il", "Rrharil.TeamGrimoire.0"],
		[en, "igallta", "Igallta.SeURa.0"],
		[zh, "Igallta", "Igallta.SeURa.0"],
		[ja, "DESTRUCTION", "DESTRUCTION321.Normal1zer.0"],
	] as const) {
		assert.deepEqual(
			rankFeatures(everything(m), query).filter((f) => f.lead),
			[],
			query,
		);
		assert.equal(rankSongs(songs, query)[0]?.song.id, id, query);
	}
});
