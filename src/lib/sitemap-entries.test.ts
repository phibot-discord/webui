import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { SITEMAP_PAGES, sitemapEntries } from "./sitemap-entries";

const LOCALE_APP = join(process.cwd(), "src/app/[locale]");

const SITEMAP_EXCLUDED = new Set([
	"/account",
	"/account/device",
	"/account/migrate",
	"/account/tunnels",
	"/compare",
	"/files",
	"/home",
	"/login/taptap",
	"/login/taptap-static",
	"/me",
	"/me/manual",
	"/me/phira",
	"/me/phira-community",
	"/phira-mp",
	"/profile",
	"/progress",
	"/save-guide",
	"/simulate",
	"/targets",
	"/trend",
	"/versions-public",
]);

function staticLocalePages(
	dir = LOCALE_APP,
	segments: string[] = [],
): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.isDirectory()) {
			if (entry.name.startsWith("[")) continue;
			out.push(
				...staticLocalePages(join(dir, entry.name), [...segments, entry.name]),
			);
		} else if (entry.name === "page.tsx") {
			out.push(segments.length ? `/${segments.join("/")}` : "/");
		}
	}
	return out;
}

test("the sitemap lists these pages", () => {
	assert.deepEqual(SITEMAP_PAGES, [
		"/",
		"/songs",
		"/charts",
		"/tags",
		"/score",
		"/phira",
		"/guess",
		"/timing",
		"/tiers",
		"/versions",
		"/status",
		"/privacy",
		"/tos",
	]);
});

test("every non-dynamic locale page is classified in SITEMAP_PAGES or SITEMAP_EXCLUDED", () => {
	const pages = staticLocalePages().sort();
	const listed = new Set(SITEMAP_PAGES);
	const unclassified = pages.filter(
		(page) => !listed.has(page) && !SITEMAP_EXCLUDED.has(page),
	);
	assert.deepEqual(
		unclassified,
		[],
		`add new public pages to SITEMAP_PAGES in src/lib/sitemap-entries.ts, or list private/internal/dynamic-sitemap routes in SITEMAP_EXCLUDED:\n${unclassified.join("\n")}`,
	);
	const overlap = SITEMAP_PAGES.filter((page) => SITEMAP_EXCLUDED.has(page));
	assert.deepEqual(overlap, []);
	const pageSet = new Set(pages);
	const stale = [...SITEMAP_EXCLUDED].filter((page) => !pageSet.has(page));
	assert.deepEqual(stale, []);
});

test("each page appears once per language with every language as an alternate", () => {
	const languages = {
		en: "https://phibot.dev/privacy",
		zh: "https://phibot.dev/zh/privacy",
		ja: "https://phibot.dev/ja/privacy",
		"x-default": "https://phibot.dev/privacy",
	};
	assert.deepEqual(sitemapEntries(["/privacy"]), [
		{ url: "https://phibot.dev/privacy", alternates: { languages } },
		{ url: "https://phibot.dev/zh/privacy", alternates: { languages } },
		{ url: "https://phibot.dev/ja/privacy", alternates: { languages } },
	]);
});

test("an ampersand is escaped", () => {
	const [entry] = sitemapEntries(["/files?view=collection&chapter=c2"]);
	assert.equal(
		entry?.url,
		"https://phibot.dev/files?view=collection&amp;chapter=c2",
	);
	assert.equal(
		entry?.alternates?.languages?.zh,
		"https://phibot.dev/zh/files?view=collection&amp;chapter=c2",
	);
});
