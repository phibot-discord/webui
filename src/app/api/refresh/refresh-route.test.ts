import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { setSessionForTest } from "@/auth";
import { setRequestLocaleForTest } from "@/i18n/server";
import { resetRateLimitForTest } from "@/server/rate-limit";
import { markSongInfoReadyForTest } from "@/server/song-info";
import { POST } from "./route";

const kv = new Map<string, string>();
const db = {
	get: async (key: string) => kv.get(key),
	set: async (key: string, value: string) => {
		kv.set(key, value);
	},
	del: async (...keys: string[]) => {
		for (const k of keys) kv.delete(k);
	},
};
let tokenReads = 0;
(globalThis as Record<string, unknown>).__phiDataHost = Promise.resolve({
	db,
	store: db,
	rt: { store: { isSessionTokenBanned: async () => false } },
	lib: {
		getToken: async () => {
			tokenReads++;
			return undefined;
		},
	},
});

beforeEach(() => {
	kv.clear();
	tokenReads = 0;
	markSongInfoReadyForTest();
	resetRateLimitForTest();
	setRequestLocaleForTest("en");
});

afterEach(() => {
	setSessionForTest();
	setRequestLocaleForTest();
});

const refresh = () =>
	POST(new Request("http://localhost/api/refresh", { method: "POST" }));

test("ten refreshes a minute reach the save, the next is refused before it reads anything, and other users are not affected", async () => {
	setSessionForTest("u1");
	for (let i = 0; i < 10; i++) {
		const res = await refresh();
		assert.equal(res.status, 200);
		assert.match(res.headers.get("content-type") ?? "", /ndjson/);
		assert.match(await res.text(), /not_bound/);
	}
	assert.equal(tokenReads, 10);
	const refused = await refresh();
	assert.equal(refused.status, 429);
	assert.ok(Number(refused.headers.get("retry-after")) >= 1);
	const body = (await refused.json()) as { code: string; retryAfter: number };
	assert.equal(body.code, "rate_limit");
	assert.ok(body.retryAfter >= 1);
	assert.equal(tokenReads, 10);
	setSessionForTest("u2");
	const other = await refresh();
	assert.equal(other.status, 200);
	await other.text();
	assert.equal(tokenReads, 11);
});

test("a signed-out refresh is refused without touching the limiter", async () => {
	setSessionForTest(null);
	for (let i = 0; i < 12; i++) {
		assert.equal((await refresh()).status, 401);
	}
	setSessionForTest("u1");
	const res = await refresh();
	assert.equal(res.status, 200);
	await res.text();
});
