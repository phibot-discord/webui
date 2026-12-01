import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { PhigrosUser } from "@/phi/lib/phigros";
import { resetSaveBlobMemForTest } from "@/phi/lib/saves";
import { setTapHttpForTest } from "@/phi/lib/tapapi";
import { markSongInfoReadyForTest } from "@/server/song-info";
import { POST } from "./route";

const KEY = "k".repeat(32);
const DISCORD_ID = "123456789012345678";
const TOKEN = `CS${"a".repeat(23)}`;
const OTHER = `CS${"b".repeat(23)}`;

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

let calls: { url: string; session: string | null }[] = [];

beforeEach(() => {
	kv.clear();
	bound = undefined;
	calls = [];
	resetSaveBlobMemForTest();
	markSongInfoReadyForTest();
	process.env.PHI_CLOUD_SYNC_KEY = KEY;
	process.env.PHI_CLOUD_SYNC_URL = "https://sync.example";
	setTapHttpForTest(async (url, init = {}) => {
		calls.push({
			url: String(url),
			session: new Headers(init.headers as HeadersInit).get("x-lc-session"),
		});
		return Response.json({ code: 211 }, { status: 404 });
	});
});

afterEach(() => {
	delete process.env.PHI_CLOUD_SYNC_KEY;
	delete process.env.PHI_CLOUD_SYNC_URL;
	setTapHttpForTest();
});

function post(body: unknown, authorization: string | null = `Bearer ${KEY}`) {
	return POST(
		new Request("http://localhost/api/bind/cloud-sync", {
			method: "POST",
			headers: authorization ? { authorization } : {},
			body: JSON.stringify(body),
		}),
	);
}

const ask = { discordId: DISCORD_ID, sessionToken: TOKEN };

test("without a configured key the route is not there", async () => {
	delete process.env.PHI_CLOUD_SYNC_KEY;
	assert.equal((await post(ask)).status, 404);
	assert.equal(calls.length, 0);
});

test("a missing or wrong key is refused before anything is read", async () => {
	for (const authorization of [null, "Bearer nope", KEY, `Bearer ${KEY}x`])
		assert.equal((await post(ask, authorization)).status, 401);
	assert.equal(calls.length, 0);
});

test("only a Discord id with a cloud-sync session token is taken", async () => {
	const refused = [
		{},
		{ discordId: DISCORD_ID },
		{ discordId: DISCORD_ID, sessionToken: "abcdefghijklmnopqrstuvwxy" },
		{ discordId: "tap:abc", sessionToken: TOKEN },
		{ discordId: 123456789012345, sessionToken: TOKEN },
	];
	for (const body of refused) assert.equal((await post(body)).status, 400);
	assert.equal(calls.length, 0);
});

test("a save that is already bound is left alone, without a read of the save server", async () => {
	bound = TOKEN;
	const res = await post(ask);
	assert.equal(res.status, 200);
	assert.deepEqual(await res.json(), { status: "unchanged" });
	assert.equal(calls.length, 0);
});

test("a new session is looked up on the cloud-sync server, over whatever was bound, and a save it cannot read binds nothing", async () => {
	bound = OTHER;
	const res = await post(ask);
	assert.equal(res.status, 502);
	assert.equal(((await res.json()) as { code: string }).code, "bind_failed");
	assert.ok(calls.length >= 1);
	for (const call of calls)
		assert.deepEqual(call, {
			url: "https://sync.example/1.1/users/me",
			session: TOKEN,
		});
	assert.equal(kv.size, 0);
});
