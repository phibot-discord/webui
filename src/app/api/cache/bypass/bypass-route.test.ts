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

const bypass = () =>
	POST(new Request("http://localhost/api/cache/bypass", { method: "POST" }));

test("ten bypasses a minute reach the save check, the next is refused before it reads anything, and other users are not affected", async () => {
	setSessionForTest("u1");
	for (let i = 0; i < 10; i++) {
		const res = await bypass();
		assert.equal(res.status, 409);
		assert.equal(((await res.json()) as { code: string }).code, "not_bound");
	}
	assert.equal(tokenReads, 10);
	const refused = await bypass();
	assert.equal(refused.status, 429);
	assert.ok(Number(refused.headers.get("retry-after")) >= 1);
	const body = (await refused.json()) as { code: string; retryAfter: number };
	assert.equal(body.code, "rate_limit");
	assert.ok(body.retryAfter >= 1);
	assert.equal(tokenReads, 10);
	setSessionForTest("u2");
	assert.equal((await bypass()).status, 409);
	assert.equal(tokenReads, 11);
});
