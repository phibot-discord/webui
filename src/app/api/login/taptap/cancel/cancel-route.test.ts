import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { setRequestLocaleForTest } from "@/i18n/server";
import { TAP_LOGIN_COOKIE } from "@/server/auth-tickets";
import { resetRateLimitForTest } from "@/server/rate-limit";
import { POST } from "./route";

const kv = new Map<string, string>();
const dels: string[] = [];
const db = {
	get: async (key: string) => kv.get(key),
	set: async (key: string, value: string) => {
		kv.set(key, value);
	},
	del: async (...keys: string[]) => {
		for (const k of keys) {
			dels.push(k);
			kv.delete(k);
		}
	},
};

(globalThis as Record<string, unknown>).__phiDataHost = Promise.resolve({
	db,
	store: db,
});

const LOGIN_ID = "a".repeat(32);

beforeEach(() => {
	kv.clear();
	dels.length = 0;
	resetRateLimitForTest();
	setRequestLocaleForTest("en");
});

afterEach(() => {
	setRequestLocaleForTest();
});

const cancel = (ip: string, cookie = true) =>
	POST(
		new Request("http://localhost/api/login/taptap/cancel", {
			method: "POST",
			headers: {
				"x-forwarded-for": ip,
				...(cookie ? { cookie: `${TAP_LOGIN_COOKIE}=${LOGIN_ID}` } : {}),
			},
		}),
	);

test("a cancel clears the stored sign-in and the cookie", async () => {
	const res = await cancel("203.0.113.5");
	assert.equal(res.status, 200);
	assert.deepEqual(await res.json(), { ok: true });
	assert.equal(dels.length, 2);
	assert.match(res.headers.get("set-cookie") ?? "", /Max-Age=0/);
});

test("thirty cancels a minute from one address pass, the next is refused before it deletes anything, and other addresses are not affected", async () => {
	for (let i = 0; i < 30; i++) {
		assert.equal((await cancel("203.0.113.5", i % 2 === 0)).status, 200);
	}
	const deleted = dels.length;
	assert.equal(deleted, 30);
	const refused = await cancel("203.0.113.5");
	assert.equal(refused.status, 429);
	assert.ok(Number(refused.headers.get("retry-after")) >= 1);
	assert.equal(refused.headers.get("set-cookie"), null);
	assert.equal(((await refused.json()) as { code: string }).code, "rate_limit");
	assert.equal(dels.length, deleted);
	assert.equal((await cancel("203.0.113.6")).status, 200);
	assert.ok(dels.length > deleted);
});
