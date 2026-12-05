import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import robots from "@/app/robots";

const ROOT = join(process.cwd(), "src/app/[locale]");

function source(path: string): string {
	return readFileSync(join(ROOT, path), "utf8");
}

test("the static legal pages refuse request data", () => {
	for (const page of ["privacy/page.tsx", "tos/page.tsx"]) {
		assert.ok(
			source(page).includes('export const dynamic = "error";'),
			`${page} must export dynamic = "error"`,
		);
	}
});

test("the root layout lists every locale, reads no request data, and sets no inherited canonical", () => {
	const layout = source("layout.tsx");
	assert.ok(layout.includes("generateStaticParams"));
	assert.ok(layout.includes("LOCALES.map"));
	for (const read of ["cookies(", "headers(", "auth(", "searchParams"]) {
		assert.ok(!layout.includes(read), `layout.tsx must not use ${read}`);
	}
	assert.ok(
		!/\b(?:alternates|canonical)\b/.test(layout),
		"layout.tsx must not set alternates.canonical (Next inherits it onto every page)",
	);
});

test("robots keeps /api/assets and /api/og/ open while disallowing /api/ and /render/", () => {
	const doc = robots();
	const rules = Array.isArray(doc.rules) ? doc.rules[0] : doc.rules;
	assert.ok(rules);
	const allow = Array.isArray(rules.allow)
		? rules.allow
		: rules.allow
			? [rules.allow]
			: [];
	const disallow = Array.isArray(rules.disallow)
		? rules.disallow
		: rules.disallow
			? [rules.disallow]
			: [];
	assert.ok(allow.includes("/api/assets"));
	assert.ok(allow.includes("/api/og/"));
	assert.ok(disallow.includes("/api/"));
	assert.ok(disallow.includes("/render/"));
	assert.match(String(doc.sitemap ?? ""), /\/sitemap\.xml$/);
});

test("the home page is static and leaves the session to the browser", () => {
	const page = source("home/page.tsx");
	assert.ok(page.includes('export const dynamic = "error";'));
	assert.ok(page.includes(" live />"));
	assert.ok(!page.includes("auth("), "home/page.tsx must not call auth()");
});

test("the status page is regenerated every five minutes from a source the framework does not cache", () => {
	const page = source("status/page.tsx");
	assert.ok(page.includes('export const dynamic = "error";'));
	assert.ok(page.includes("export const revalidate = 300;"));
	assert.ok(page.includes("refreshMs={revalidate * 1000}"));
	assert.ok(page.includes("if (!isLocale(locale)) notFound();"));
	const data = source("../../server/status.ts");
	assert.ok(data.includes("fetchImpl: StatusFetch = outgoingFetch,"));
	assert.ok(
		!data.includes("cache:"),
		"status.ts must not pass fetch cache options",
	);
});
