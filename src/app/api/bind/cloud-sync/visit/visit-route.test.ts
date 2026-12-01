import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { setSessionForTest } from "@/auth";
import { setRequestLocaleForTest } from "@/i18n/server";
import { kvKey } from "@/phi/lib/const";
import { PhigrosUser } from "@/phi/lib/phigros";
import { setTapHttpForTest } from "@/phi/lib/tapapi";
import { markSongInfoReadyForTest } from "@/server/song-info";
import { GET } from "./route";

const KEY = "k".repeat(32);
const DISCORD_ID = "123456789012345678";
const TOKEN = `CS${"a".repeat(23)}`;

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

let worker: () => Response;
let asked = 0;
const realFetch = globalThis.fetch;

beforeEach(() => {
	kv.clear();
	bound = TOKEN;
	asked = 0;
	worker = () => Response.json({ sessionToken: TOKEN });
	markSongInfoReadyForTest();
	setRequestLocaleForTest("en");
	setSessionForTest(DISCORD_ID);
	process.env.PHI_CLOUD_SYNC_KEY = KEY;
	process.env.PHI_CLOUD_SYNC_URL = "https://sync.example";
	globalThis.fetch = (async () => {
		asked += 1;
		return worker();
	}) as typeof fetch;
	setTapHttpForTest(async () => Response.json({ code: 211 }, { status: 404 }));
});

afterEach(() => {
	globalThis.fetch = realFetch;
	delete process.env.PHI_CLOUD_SYNC_KEY;
	delete process.env.PHI_CLOUD_SYNC_URL;
	setTapHttpForTest();
	setSessionForTest();
	setRequestLocaleForTest();
});

const visit = (query = "") =>
	GET(new Request(`https://site.example/api/bind/cloud-sync/visit${query}`));

test("a visitor whose save is bound goes on to their cards, in their language", async () => {
	const res = await visit("?locale=zh");
	assert.equal(res.status, 303);
	assert.equal(res.headers.get("location"), "https://site.example/zh/me/b30");
	assert.equal(
		(await visit()).headers.get("location"),
		"https://site.example/me/b30",
	);
	assert.equal(
		(await visit("?locale=//evil.example")).headers.get("location"),
		"https://site.example/me/b30",
		"the language is one of ours or English, never part of the address",
	);
});

test("with nothing to bind the visitor goes back to the bind panel, marked so that it does not send them here again", async () => {
	bound = undefined;
	worker = () => Response.json({ code: "no_save" }, { status: 404 });
	const res = await visit("?locale=ja");
	assert.equal(res.status, 303);
	assert.equal(
		res.headers.get("location"),
		"https://site.example/ja/me?claim=none",
	);
});

test("a visitor with another save bound goes on to their cards, and nothing is bound over it or asked of the Worker", async () => {
	const other = "a".repeat(25);
	bound = other;
	const res = await visit();
	assert.equal(res.status, 303);
	assert.equal(res.headers.get("location"), "https://site.example/me/b30");
	assert.equal(bound, other);
	assert.equal(asked, 0);
	assert.equal(kv.size, 0);
});

test("a visitor with manual scores goes on to their cards, and nothing is bound or asked of the Worker", async () => {
	bound = undefined;
	kv.set(
		kvKey("manualSave", DISCORD_ID),
		JSON.stringify({ v: 1, playerId: "Player", records: [] }),
	);
	const manual = kv.get(kvKey("manualSave", DISCORD_ID));
	const res = await visit();
	assert.equal(res.status, 303);
	assert.equal(res.headers.get("location"), "https://site.example/me/b30");
	assert.equal(asked, 0);
	assert.deepEqual([...kv.keys()], [kvKey("manualSave", DISCORD_ID)]);
	assert.equal(kv.get(kvKey("manualSave", DISCORD_ID)), manual);
});

test("nobody signed in is not sent anywhere", async () => {
	setSessionForTest(null);
	assert.equal((await visit()).status, 401);
});
