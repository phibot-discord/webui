import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { setSessionForTest } from "@/auth";
import { setRequestLocaleForTest } from "@/i18n/server";
import { PhigrosUser } from "@/phi/lib/phigros";
import { resetSaveBlobMemForTest } from "@/phi/lib/saves";
import { setTapHttpForTest } from "@/phi/lib/tapapi";
import { resetRateLimitForTest } from "@/server/rate-limit";
import { markSongInfoReadyForTest } from "@/server/song-info";
import { POST } from "./route";

const KEY = "k".repeat(32);
const DISCORD_ID = "123456789012345678";
const TOKEN = `CS${"a".repeat(23)}`;
const FRESH = `CS${"c".repeat(23)}`;
const TAPTAP = "abcdefghijklmnopqrstuvwxy";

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
let bound: string | undefined;
(globalThis as Record<string, unknown>).__phiDataHost = Promise.resolve({
	db,
	store: db,
	rt: {
		PhigrosUser,
		store: {
			getSessionToken: async () => bound,
			isSessionTokenBanned: async () => false,
		},
	},
});

let asked: { url: string; auth: string | null; body: unknown }[] = [];
let reads: { url: string; session: string | null }[] = [];
let worker: () => Response;
const realFetch = globalThis.fetch;

beforeEach(() => {
	kv.clear();
	bound = TOKEN;
	asked = [];
	reads = [];
	worker = () => Response.json({ sessionToken: FRESH });
	resetSaveBlobMemForTest();
	markSongInfoReadyForTest();
	resetRateLimitForTest();
	setRequestLocaleForTest("en");
	setSessionForTest(DISCORD_ID);
	process.env.PHI_CLOUD_SYNC_KEY = KEY;
	process.env.PHI_CLOUD_SYNC_URL = "https://sync.example";
	globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
		asked.push({
			url: String(input),
			auth: new Headers(init?.headers).get("authorization"),
			body: init?.body ? JSON.parse(String(init.body)) : undefined,
		});
		return worker();
	}) as typeof fetch;
	setTapHttpForTest(async (url, init = {}) => {
		reads.push({
			url: String(url),
			session: new Headers(init.headers as HeadersInit).get("x-lc-session"),
		});
		return Response.json({ code: 211 }, { status: 404 });
	});
});

afterEach(() => {
	globalThis.fetch = realFetch;
	delete process.env.PHI_CLOUD_SYNC_KEY;
	delete process.env.PHI_CLOUD_SYNC_URL;
	setTapHttpForTest();
	setSessionForTest();
	setRequestLocaleForTest();
});

const revoke = () =>
	POST(
		new Request("http://localhost/api/save-relay/revoke", { method: "POST" }),
	);

const code = async (res: Response) =>
	[res.status, ((await res.json()) as { code: string }).code] as const;

test("nobody signed in, a TapTap sign-in and an unconfigured server are refused before the Worker is asked", async () => {
	setSessionForTest(null);
	assert.equal((await revoke()).status, 401);
	setSessionForTest("tap:abcdef");
	assert.equal((await revoke()).status, 403);
	setSessionForTest(DISCORD_ID);
	delete process.env.PHI_CLOUD_SYNC_KEY;
	assert.equal((await revoke()).status, 404);
	assert.equal(asked.length, 0);
});

test("the Worker is asked to sign the signed-in Discord account out, and a bound PhiBot save moves to the new session", async () => {
	const res = await revoke();
	assert.equal(res.status, 200);
	assert.deepEqual(await res.json(), { status: "revoked", rebound: false });
	assert.deepEqual(asked, [
		{
			url: "https://sync.example/bind/revoke",
			auth: `Bearer ${KEY}`,
			body: { discordId: DISCORD_ID },
		},
	]);
	assert.ok(reads.length >= 1);
	for (const read of reads) assert.equal(read.session, FRESH);
});

test("a TapTap save that is bound stays bound and is not read", async () => {
	bound = TAPTAP;
	const res = await revoke();
	assert.deepEqual(await res.json(), { status: "revoked", rebound: null });
	assert.equal(reads.length, 0);
	assert.equal(kv.size, 0);
});

test("without an account on PhiBot Save, or without a usable answer, nothing is bound", async () => {
	worker = () => Response.json({ code: "no_account" }, { status: 404 });
	assert.deepEqual(await code(await revoke()), [404, "no_account"]);
	const odd = [
		() => Response.json({ sessionToken: TAPTAP }),
		() => new Response("<html>blocked</html>", { status: 429 }),
		() => {
			throw new Error("network down");
		},
	];
	for (const reply of odd) {
		worker = reply;
		assert.deepEqual(await code(await revoke()), [502, "relay_unavailable"]);
	}
	assert.equal(reads.length, 0);
});
