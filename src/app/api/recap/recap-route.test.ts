import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { setSessionForTest } from "@/auth";
import { setRequestLocaleForTest } from "@/i18n/server";
import { REVIEW_OPENS_AT } from "@/lib/review-window";
import { resetManualMemForTest } from "@/server/manual";
import { markSongInfoReadyForTest } from "@/server/song-info";
import { GET } from "./route";

const env = { ...process.env };
const realNow = Date.now;
const reads: string[] = [];

(globalThis as Record<string, unknown>).__phiDataHost = Promise.resolve({
	db: {
		get: async (key: string) => {
			reads.push(key);
			return undefined;
		},
	},
	store: { get: async () => undefined },
	rt: {},
	lib: {
		getBoundToken: async (_rt: unknown, userId: string) => {
			reads.push(`token:${userId}`);
			return undefined;
		},
	},
});

beforeEach(() => {
	markSongInfoReadyForTest();
	resetManualMemForTest();
	setRequestLocaleForTest("en");
	process.env.VERCEL_ENV = "production";
	process.env.CLOUDFLARE_R2_BUCKET = "off";
	reads.length = 0;
});

afterEach(() => {
	Date.now = realNow;
	setSessionForTest();
	setRequestLocaleForTest();
	process.env = { ...env };
});

async function ask(userId: string | null, now: number) {
	Date.now = () => now;
	setSessionForTest(userId);
	const res = await GET();
	return {
		status: res.status,
		cache: res.headers.get("cache-control"),
		body: (await res.json()) as Record<string, unknown>,
	};
}

test("a signed-out request is refused before anything is read", async () => {
	const res = await ask(null, REVIEW_OPENS_AT);
	assert.equal(res.status, 401);
	assert.deepEqual(reads, []);
});

test("before the window opens the answer says it is closed and reads nothing", async () => {
	const res = await ask("u1", REVIEW_OPENS_AT - 1);
	assert.equal(res.status, 200);
	assert.equal(res.cache, "private, no-store");
	assert.deepEqual(res.body, { ready: false, closed: true });
	assert.deepEqual(reads, []);
});

test("once the window is open a player without a bound save gets a plain false", async () => {
	const res = await ask("u1", REVIEW_OPENS_AT);
	assert.equal(res.status, 200);
	assert.deepEqual(res.body, { ready: false });
	assert.ok(reads.includes("token:u1"));
});
