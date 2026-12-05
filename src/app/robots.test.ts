import assert from "node:assert/strict";
import test from "node:test";
import robots from "./robots";

test("robots keeps crawlers out of the API, renders, private and internal routes but not the OG images", () => {
	const out = robots();
	assert.equal(out.sitemap, "https://phibot.dev/sitemap.xml");
	const rules = Array.isArray(out.rules) ? out.rules[0] : out.rules;
	assert.equal(rules?.userAgent, "*");
	assert.deepEqual(rules?.allow, ["/", "/api/og/", "/api/assets"]);
	const disallow = new Set(
		Array.isArray(rules?.disallow)
			? rules.disallow
			: rules?.disallow
				? [rules.disallow]
				: [],
	);
	for (const path of [
		"/api/",
		"/render/",
		"/me",
		"/zh/me",
		"/ja/me",
		"/account",
		"/zh/account",
		"/ja/account",
		"/profile",
		"/zh/profile",
		"/login",
		"/home",
		"/zh/home",
		"/files-static",
		"/songs-live",
		"/tiers-level",
		"/versions-public",
		"/guess-daily",
	]) {
		assert.ok(disallow.has(path), `expected ${path} to be disallowed`);
	}
	assert.ok(!disallow.has("/p/"));
	assert.ok(!disallow.has("/songs"));
});
