import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { setSessionForTest } from "@/auth";
import { setRequestLocaleForTest } from "@/i18n/server";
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

beforeEach(() => {
	kv.clear();
	dels.length = 0;
	resetRateLimitForTest();
	setRequestLocaleForTest("en");
});

afterEach(() => {
	setSessionForTest();
	setRequestLocaleForTest();
});

const cancel = () => POST();

test("a signed-out cancel is refused", async () => {
	setSessionForTest(null);
	const res = await cancel();
	assert.equal(res.status, 401);
	assert.equal(dels.length, 0);
});

test("thirty cancels a minute pass, the next is refused before it deletes anything, and other users are not affected", async () => {
	setSessionForTest("u1");
	for (let i = 0; i < 30; i++) {
		const res = await cancel();
		assert.equal(res.status, 200);
		assert.deepEqual(await res.json(), { ok: true });
	}
	const deleted = dels.length;
	assert.ok(deleted > 0);
	const refused = await cancel();
	assert.equal(refused.status, 429);
	assert.ok(Number(refused.headers.get("retry-after")) >= 1);
	assert.equal(((await refused.json()) as { code: string }).code, "rate_limit");
	assert.equal(dels.length, deleted);
	setSessionForTest("u2");
	assert.equal((await cancel()).status, 200);
	assert.ok(dels.length > deleted);
});
