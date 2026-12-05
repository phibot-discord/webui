import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { setRequestLocaleForTest } from "@/i18n/server";
import { localeAlternates } from "@/lib/locale-path";
import {
	homeMetadata,
	pageJsonLd,
	pageMetadata,
	siteJsonLd,
	songJsonLd,
} from "./og-meta";

afterEach(() => {
	setRequestLocaleForTest();
});

test("a page's canonical is its own language's address and hreflang lists every language", async () => {
	for (const [locale, canonical, ogLocale, alts] of [
		["en", "/privacy", "en_US", ["zh_CN", "ja_JP"]],
		["zh", "/zh/privacy", "zh_CN", ["en_US", "ja_JP"]],
		["ja", "/ja/privacy", "ja_JP", ["en_US", "zh_CN"]],
	] as const) {
		setRequestLocaleForTest(locale);
		const meta = await pageMetadata("privacy", { path: "/privacy" });
		assert.deepEqual(
			meta.alternates,
			{ canonical, languages: localeAlternates("/privacy") },
			locale,
		);
		assert.equal(meta.openGraph?.url, canonical, locale);
		assert.equal(meta.openGraph?.locale, ogLocale, locale);
		assert.deepEqual(meta.openGraph?.alternateLocale, [...alts], locale);
	}
});

test("the landing page names / in its own language as canonical", async () => {
	setRequestLocaleForTest("zh");
	const meta = await homeMetadata();
	assert.equal(meta.alternates?.canonical, "/zh");
});

test("a noindex page has robots index false and no alternates", async () => {
	setRequestLocaleForTest("en");
	const meta = await pageMetadata("tags", { noindex: true });
	assert.deepEqual(meta.robots, { index: false });
	assert.equal(meta.alternates, undefined);
});

test("siteJsonLd includes WebSite with SearchAction and WebApplication", async () => {
	setRequestLocaleForTest("zh");
	const ld = await siteJsonLd();
	const graph = ld["@graph"] as Record<string, unknown>[];
	const site = graph.find((n) => n["@type"] === "WebSite");
	const app = graph.find((n) => n["@type"] === "WebApplication");
	assert.ok(site);
	assert.ok(app);
	assert.equal(site.url, "https://phibot.dev/zh");
	assert.equal(
		(site.potentialAction as { target: { urlTemplate: string } }).target
			.urlTemplate,
		"https://phibot.dev/zh/songs?q={search_term_string}",
	);
});

test("songJsonLd emits MusicRecording with ISO duration and BreadcrumbList", async () => {
	setRequestLocaleForTest("en");
	const ld = await songJsonLd({
		id: "Glaciaxion.SunsetRay.0",
		title: "Glaciaxion",
		composer: "SunsetRay",
		chapter: "Chapter I",
		length: "2:06",
		aliases: ["冰川"],
		levels: [{ rank: "IN", constant: 12.6 }],
	});
	const graph = ld["@graph"] as Record<string, unknown>[];
	const rec = graph.find((n) => n["@type"] === "MusicRecording");
	const bc = graph.find((n) => n["@type"] === "BreadcrumbList");
	assert.ok(rec);
	assert.ok(bc);
	assert.equal(rec.duration, "PT2M6S");
	assert.deepEqual(rec.byArtist, { "@type": "MusicGroup", name: "SunsetRay" });
	assert.deepEqual(rec.alternateName, ["冰川"]);
	assert.equal((bc.itemListElement as unknown[]).length, 3);
});

test("pageJsonLd emits typed page node and BreadcrumbList", async () => {
	setRequestLocaleForTest("ja");
	const ld = await pageJsonLd("score", {
		path: "/score",
		type: "WebApplication",
	});
	const graph = ld["@graph"] as Record<string, unknown>[];
	const app = graph.find((n) => n["@type"] === "WebApplication");
	const bc = graph.find((n) => n["@type"] === "BreadcrumbList");
	assert.ok(app);
	assert.ok(bc);
	assert.equal(app.url, "https://phibot.dev/ja/score");
	assert.equal((bc.itemListElement as unknown[]).length, 2);
});
