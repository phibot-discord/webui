import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { LOCALES } from "@/i18n/config";
import { setRequestLocaleForTest } from "@/i18n/server";
import { OG_VERSION, ogShareUrl } from "@/lib/og";
import { resetRateLimitForTest } from "@/server/rate-limit";
import { GET } from "./route";

beforeEach(() => {
	resetRateLimitForTest();
	setRequestLocaleForTest("en");
});

afterEach(() => setRequestLocaleForTest());

function share(url: string, ip = "203.0.113.70") {
	const [, , , , slug = "", kind = ""] = new URL(
		url,
		"http://localhost",
	).pathname
		.split("/")
		.map(decodeURIComponent);
	return GET(
		new Request(`http://localhost${url}`, {
			headers: { "x-forwarded-for": ip },
		}),
		{ params: Promise.resolve({ slug, kind }) },
	);
}

test("the share image URLs the site builds are answered as before", async () => {
	for (const locale of LOCALES) {
		const res = await share(ogShareUrl("x", "b30", locale));
		assert.equal(res.status, 404, locale);
		assert.equal(
			((await res.json()) as { code?: string }).code,
			"share_not_found",
		);
	}
});

test("junk, repeated or invalid share image parameters are redirected to the clean URL, before the limiter", async () => {
	const clean = ogShareUrl("x", "b30", "ja");
	const cases: [string, string][] = [
		[`${clean}&x=1`, clean],
		[`${clean}&lang=en`, clean],
		[
			`/api/og/share/x/b30?lang=xx&v=${OG_VERSION}`,
			`/api/og/share/x/b30?v=${OG_VERSION}`,
		],
		["/api/og/share/x/b30?lang=ja&v=0", "/api/og/share/x/b30?lang=ja"],
	];
	for (const [url, want] of cases) {
		const res = await share(url);
		assert.equal(res.status, 308, url);
		assert.equal(res.headers.get("location"), want, url);
		assert.equal(res.headers.get("cache-control"), "public, max-age=3600");
		assert.notEqual((await share(want)).status, 308, `${want} is clean`);
	}
	for (let i = 0; i < 40; i++) {
		assert.equal((await share(`${clean}&n=${i}`, "203.0.113.71")).status, 308);
	}
	const after = await share(clean, "203.0.113.71");
	assert.equal(
		after.status,
		404,
		"the redirects did not count against the limit",
	);
});
