import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { setRequestLocaleForTest } from "@/i18n/server";
import { rateLimitBy, resetRateLimitForTest } from "@/server/rate-limit";
import { GET } from "./route";

beforeEach(() => {
	resetRateLimitForTest();
	setRequestLocaleForTest("en");
});

afterEach(() => setRequestLocaleForTest());

test("a full charts bucket refuses the address before any catalog work", async () => {
	for (let i = 0; i < 60; i++) rateLimitBy("charts:203.0.113.30", 60);
	const res = await GET(
		new Request("http://localhost/api/charts", {
			headers: { "x-forwarded-for": "203.0.113.30" },
		}),
	);
	assert.equal(res.status, 429);
	const body = (await res.json()) as { code: string };
	assert.equal(body.code, "rate_limit");
	assert.ok(Number(res.headers.get("retry-after")) >= 1);
});

test("backgrounds=1 serves background options under the long CDN cache header with ETag revalidation", async () => {
	const first = await GET(
		new Request("http://localhost/api/charts?backgrounds=1", {
			headers: { "x-forwarded-for": "203.0.113.31" },
		}),
	);
	assert.equal(first.status, 200);
	assert.match(first.headers.get("cache-control") ?? "", /s-maxage=43200/);
	const etag = first.headers.get("etag");
	assert.ok(etag);
	const items = (await first.json()) as { id: string; song: string }[];
	assert.ok(Array.isArray(items));
	const second = await GET(
		new Request("http://localhost/api/charts?backgrounds=1", {
			headers: {
				"x-forwarded-for": "203.0.113.31",
				"if-none-match": etag,
			},
		}),
	);
	assert.equal(second.status, 304);
});
