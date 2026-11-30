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
