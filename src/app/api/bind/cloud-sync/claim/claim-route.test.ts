import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { setSessionForTest } from "@/auth";
import { setRequestLocaleForTest } from "@/i18n/server";
import { kvKey } from "@/phi/lib/const";
import { PhigrosUser } from "@/phi/lib/phigros";
import { resetSaveBlobMemForTest } from "@/phi/lib/saves";
import { setTapHttpForTest } from "@/phi/lib/tapapi";
import { resetRateLimitForTest } from "@/server/rate-limit";
import {
	claimSaveOnVisit,
	cloudSyncSession,
	saveWaiting,
} from "@/server/save-relay";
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

let asked: { url: string; auth: string | null }[] = [];
let reads: { url: string; session: string | null }[] = [];
let worker: () => Response;
const realFetch = globalThis.fetch;

beforeEach(() => {
	kv.clear();
	bound = undefined;
	asked = [];
	reads = [];
	worker = () => Response.json({ sessionToken: TOKEN });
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

const claim = () =>
	POST(
		new Request("http://localhost/api/bind/cloud-sync/claim", {
			method: "POST",
		}),
	);

test("nobody signed in, a TapTap sign-in and an unconfigured server are refused before the Worker is asked", async () => {
	setSessionForTest(null);
	assert.equal((await claim()).status, 401);
	setSessionForTest("tap:abcdef");
	assert.equal((await claim()).status, 403);
	setSessionForTest(DISCORD_ID);
	delete process.env.PHI_CLOUD_SYNC_KEY;
	assert.equal((await claim()).status, 404);
	assert.equal(asked.length, 0);
});

test("the Worker is asked for the signed-in Discord account's session, with the shared key, and a save already bound is left alone", async () => {
	bound = TOKEN;
	const res = await claim();
	assert.equal(res.status, 200);
	assert.deepEqual(await res.json(), { status: "unchanged" });
	assert.deepEqual(asked, [
		{
			url: `https://sync.example/bind/session?discordId=${DISCORD_ID}`,
			auth: `Bearer ${KEY}`,
		},
	]);
	assert.equal(reads.length, 0);
});

test("with no save on PhiBot Save yet the answer says so and nothing is bound", async () => {
	for (const code of ["no_account", "no_save"]) {
		worker = () => Response.json({ code }, { status: 404 });
		const res = await claim();
		assert.deepEqual(
			[res.status, ((await res.json()) as { code: string }).code],
			[404, "no_save"],
		);
	}
	assert.equal(reads.length, 0);
	assert.equal(kv.size, 0);
});

test("an answer that is not a cloud-sync session binds nothing", async () => {
	const odd = [
		() => Response.json({ sessionToken: "abcdefghijklmnopqrstuvwxy" }),
		() => new Response("<html>blocked</html>", { status: 403 }),
		() => {
			throw new Error("network down");
		},
	];
	for (const reply of odd) {
		worker = reply;
		const res = await claim();
		assert.deepEqual(
			[res.status, ((await res.json()) as { code: string }).code],
			[502, "relay_unavailable"],
		);
	}
	assert.equal(reads.length, 0);
});

test("a new session is looked up on the cloud-sync server, over whatever was bound, and a save it cannot read binds nothing", async () => {
	bound = OTHER;
	const res = await claim();
	assert.equal(res.status, 502);
	assert.equal(((await res.json()) as { code: string }).code, "bind_failed");
	assert.ok(reads.length >= 1);
	for (const read of reads)
		assert.deepEqual(read, {
			url: "https://sync.example/1.1/users/me",
			session: TOKEN,
		});
	assert.equal(kv.size, 0);
});

test("a visit leaves a bound save alone, and binds nothing for a TapTap sign-in, without a save, or after the player unbound it themselves", async () => {
	bound = TOKEN;
	assert.equal(await claimSaveOnVisit(DISCORD_ID), true);
	assert.equal(asked.length, 0, "the Worker is not asked when a save is bound");
	assert.equal(await claimSaveOnVisit("tap:abcdef"), false);
	bound = undefined;
	kv.set(kvKey("webSaveLeft", DISCORD_ID), "1");
	assert.equal(await claimSaveOnVisit(DISCORD_ID), false);
	assert.equal(asked.length, 0, "the Worker is not asked for someone who left");
	kv.clear();
	assert.equal(await claimSaveOnVisit(DISCORD_ID), false);
	assert.equal(asked.length, 1, "with nothing bound the Worker is asked");
	assert.ok(reads.length >= 1, "and the save it names is looked up");
	worker = () => Response.json({ code: "no_save" }, { status: 404 });
	assert.equal(await claimSaveOnVisit(DISCORD_ID), false);
});

test("asking whether a save is waiting gives the Worker 4 seconds, where a claim gets 15", async () => {
	const realTimeout = AbortSignal.timeout;
	const waits: number[] = [];
	AbortSignal.timeout = (ms) => {
		waits.push(ms);
		return realTimeout.call(AbortSignal, ms);
	};
	try {
		assert.equal(await saveWaiting(DISCORD_ID), true);
		assert.deepEqual(await cloudSyncSession(DISCORD_ID), { token: TOKEN });
		assert.deepEqual(waits, [4_000, 15_000]);
	} finally {
		AbortSignal.timeout = realTimeout;
	}
});
