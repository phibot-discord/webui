import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { LOCALES } from "@/i18n/config";
import { OG_VERSION, ogPageUrl } from "@/lib/og";
import { resetRateLimitForTest } from "@/server/rate-limit";
import { GET } from "./route";

beforeEach(() => resetRateLimitForTest());

test("an address gets 30 page images a minute, then the fallback image", async () => {
	const from = (ip: string) =>
		GET(
			new Request("http://localhost/api/og/nope", {
				headers: { "x-forwarded-for": ip },
			}),
			{ params: Promise.resolve({ id: "nope" }) },
		);
	for (let i = 0; i < 30; i++) {
		assert.equal((await from("203.0.113.50")).status, 404, `request ${i + 1}`);
	}
	const refused = await from("203.0.113.50");
	assert.equal(refused.status, 302);
	assert.equal(refused.headers.get("location"), "/og/fallback.jpg");
	assert.equal((await from("203.0.113.51")).status, 404);
});

function page(url: string, id: string, ip = "203.0.113.60") {
	return GET(
		new Request(`http://localhost${url}`, {
			headers: { "x-forwarded-for": ip },
		}),
		{ params: Promise.resolve({ id }) },
	);
}

test("the page image URLs the site builds are answered as before", async () => {
	const owner = process.env.PHI_OG_UID;
	delete process.env.PHI_OG_UID;
	try {
		for (const locale of LOCALES) {
			const res = await page(ogPageUrl("home", locale), "home");
			assert.equal(res.status, 302, locale);
			assert.equal(res.headers.get("location"), "/og/fallback.jpg");
		}
		const reordered = await page(
			`/api/og/home?v=${OG_VERSION}&lang=ja`,
			"home",
		);
		assert.equal(reordered.status, 302);
	} finally {
		if (owner !== undefined) process.env.PHI_OG_UID = owner;
	}
});

test("junk, repeated or invalid page image parameters are redirected to the clean URL", async () => {
	const clean = ogPageUrl("pv", "zh");
	const cases: [string, string][] = [
		[`${clean}&x=1`, clean],
		[`${clean}&lang=zh`, clean],
		[`${clean}&v=${OG_VERSION}`, clean],
		[`/api/og/pv?lang=ko&v=${OG_VERSION}`, `/api/og/pv?v=${OG_VERSION}`],
		["/api/og/pv?lang=zh&v=1", "/api/og/pv?lang=zh"],
		["/api/og/pv?utm_source=x", "/api/og/pv"],
	];
	for (const [url, want] of cases) {
		const res = await page(url, "pv");
		assert.equal(res.status, 308, url);
		assert.equal(res.headers.get("location"), want, url);
		assert.equal(res.headers.get("cache-control"), "public, max-age=3600");
	}
	for (let i = 0; i < 40; i++) {
		assert.equal(
			(await page(`${clean}&n=${i}`, "pv", "203.0.113.61")).status,
			308,
		);
	}
	const after = await page(
		`/api/og/nope?lang=en&v=${OG_VERSION}`,
		"nope",
		"203.0.113.61",
	);
	assert.equal(
		after.status,
		404,
		"the redirects did not count against the limit",
	);
});
