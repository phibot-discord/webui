import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { setRequestLocaleForTest } from "@/i18n/server";
import { resetRateLimitForTest } from "@/server/rate-limit";
import { GET } from "./route";

beforeEach(() => {
	resetRateLimitForTest();
	setRequestLocaleForTest("en");
});

afterEach(() => setRequestLocaleForTest());

test("any query is redirected to the bare listing, before the limiter counts it", async () => {
	const env = { ...process.env };
	process.env.CLOUDFLARE_R2_PUBLIC_BASE = "";
	const from = (path: string) =>
		GET(
			new Request(`http://localhost${path}`, {
				headers: { "x-forwarded-for": "203.0.113.20" },
			}),
		);
	try {
		for (const path of [
			"/api/assets?r=1",
			"/api/assets?r=1&r=1",
			"/api/assets?x=1",
			"/api/assets?",
		]) {
			const res = await from(path);
			if (path.endsWith("?")) {
				assert.equal(res.status, 503, path);
				continue;
			}
			assert.equal(res.status, 308, path);
			assert.equal(res.headers.get("location"), "/api/assets");
			assert.equal(res.headers.get("cache-control"), "public, max-age=3600");
		}
		for (let i = 0; i < 70; i++) {
			assert.equal((await from(`/api/assets?r=${i}`)).status, 308);
		}
		const clean = await from("/api/assets");
		assert.equal(clean.status, 503, "answered, the redirects were not counted");
		assert.equal(clean.headers.get("location"), null);
	} finally {
		process.env = env;
	}
});

test("an address gets 60 asset requests a minute, other addresses are not affected", async () => {
	const env = { ...process.env };
	process.env.CLOUDFLARE_R2_PUBLIC_BASE = "";
	const from = (ip: string) =>
		GET(
			new Request("http://localhost/api/assets", {
				headers: { "x-forwarded-for": ip },
			}),
		);
	try {
		for (let i = 0; i < 60; i++) {
			assert.equal(
				(await from("203.0.113.10")).status,
				503,
				`request ${i + 1}`,
			);
		}
		const refused = await from("203.0.113.10");
		assert.equal(refused.status, 429);
		const body = (await refused.json()) as { code: string };
		assert.equal(body.code, "rate_limit");
		assert.ok(refused.headers.get("retry-after"));
		assert.equal((await from("203.0.113.11")).status, 503);
	} finally {
		process.env = env;
	}
});
