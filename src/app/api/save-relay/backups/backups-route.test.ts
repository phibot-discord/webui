import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { setSessionForTest } from "@/auth";
import { setRequestLocaleForTest } from "@/i18n/server";
import { resetRateLimitForTest } from "@/server/rate-limit";
import { GET } from "./file/route";
import { POST } from "./route";

const KEY = "k".repeat(32);
const DISCORD_ID = "123456789012345678";

type Call = {
	url: string;
	method: string;
	auth: string | null;
	body?: unknown;
};
let calls: Call[] = [];
let reply: () => Response;
const realFetch = globalThis.fetch;

beforeEach(() => {
	calls = [];
	process.env.PHI_CLOUD_SYNC_KEY = KEY;
	process.env.PHI_CLOUD_SYNC_URL = "https://sync.example";
	resetRateLimitForTest();
	setRequestLocaleForTest("en");
	setSessionForTest(DISCORD_ID);
	globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
		calls.push({
			url: String(input),
			method: init?.method ?? "GET",
			auth: new Headers(init?.headers).get("authorization"),
			body: init?.body ? JSON.parse(String(init.body)) : undefined,
		});
		return reply();
	}) as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = realFetch;
	delete process.env.PHI_CLOUD_SYNC_KEY;
	delete process.env.PHI_CLOUD_SYNC_URL;
	setSessionForTest();
	setRequestLocaleForTest();
});

const SUMMARY = "Bl8BZneGQYEBBFRlc3QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
const FILE = "0123456789abcdef01234567";
const state = {
	keep: 2,
	maxKeep: 2,
	current: {
		id: "fedcba9876543210fedcba98",
		size: 30000,
		createdAt: "2026-12-02T10:00:00.000Z",
		summary: SUMMARY,
		modifiedAt: "2026-12-02T10:00:00.000Z",
	},
	backups: [
		{
			id: FILE,
			size: 29000,
			createdAt: "2026-12-01T10:00:00.000Z",
			pinned: true,
			summary: null,
			modifiedAt: null,
			replacedAt: "2026-12-02T10:00:00.000Z",
		},
	],
};

const send = (body: unknown) =>
	POST(
		new Request("http://localhost/api/save-relay/backups", {
			method: "POST",
			body: JSON.stringify(body),
		}),
	);

test("a backup change goes to the Worker under the signed-in account, and summaries come back read", async () => {
	reply = () => Response.json({ ok: true, changed: true, backups: state });
	const res = await send({ action: "pin", id: FILE, discordId: "999" });
	assert.equal(res.status, 200);
	assert.deepEqual(calls, [
		{
			url: "https://sync.example/bind/backups",
			method: "POST",
			auth: `Bearer ${KEY}`,
			body: { discordId: DISCORD_ID, action: "pin", id: FILE },
		},
	]);
	const body = (await res.json()) as {
		backups: {
			current: { summary: { rks: number; challengeModeRank: number } };
			backups: { pinned: boolean; summary: unknown }[];
		};
		reread: unknown;
	};
	assert.equal(body.backups.current.summary.challengeModeRank, 351);
	assert.ok(Math.abs(body.backups.current.summary.rks - 16.8083) < 1e-4);
	assert.deepEqual(
		[body.backups.backups[0]?.pinned, body.backups.backups[0]?.summary],
		[true, null],
	);
	assert.equal(body.reread, null);
});

test("how many to keep is 1 or 2, every other change needs a file id, and nothing else is passed on", async () => {
	reply = () => Response.json({ ok: true, changed: true, backups: state });
	assert.equal((await send({ action: "keep", keep: 2 })).status, 200);
	assert.deepEqual(calls[0]?.body, {
		discordId: DISCORD_ID,
		action: "keep",
		keep: 2,
	});
	for (const bad of [
		{ action: "keep", keep: 3 },
		{ action: "keep", keep: 0 },
		{ action: "restore" },
		{ action: "delete", id: "../x" },
		{ action: "wipe", id: FILE },
	])
		assert.equal((await send(bad)).status, 400, JSON.stringify(bad));
	assert.equal(calls.length, 1);
});

test("the Worker's refusals keep their code, and anything else reads as unavailable", async () => {
	reply = () =>
		Response.json({ code: "pin_limit", backups: state }, { status: 409 });
	const limit = await send({ action: "pin", id: FILE });
	assert.deepEqual(
		[limit.status, ((await limit.json()) as { code: string }).code],
		[409, "pin_limit"],
	);
	reply = () => Response.json({ code: "no_account" }, { status: 404 });
	assert.equal((await send({ action: "restore", id: FILE })).status, 404);
	reply = () => new Response("<html>blocked</html>", { status: 403 });
	const odd = await send({ action: "delete", id: FILE });
	assert.deepEqual(
		[odd.status, ((await odd.json()) as { code: string }).code],
		[502, "relay_unavailable"],
	);
});

test("a backup downloads as a zip named by its date, for its owner's id only", async () => {
	reply = () =>
		new Response(new Uint8Array([80, 75, 3, 4]), {
			headers: { "last-modified": "Tue, 01 Dec 2026 10:05:00 GMT" },
		});
	const res = await GET(
		new Request(`http://localhost/api/save-relay/backups/file?id=${FILE}`),
	);
	assert.equal(res.status, 200);
	assert.equal(
		res.headers.get("content-disposition"),
		'attachment; filename="phibot-save-20261201-1005.zip"',
	);
	assert.deepEqual(
		[...new Uint8Array(await res.arrayBuffer())],
		[80, 75, 3, 4],
	);
	assert.equal(
		calls[0]?.url,
		`https://sync.example/bind/backups/file?discordId=${DISCORD_ID}&id=${FILE}`,
	);
	assert.equal(
		(
			await GET(
				new Request("http://localhost/api/save-relay/backups/file?id=x"),
			)
		).status,
		400,
	);
	reply = () => new Response("", { status: 404 });
	assert.equal(
		(
			await GET(
				new Request(`http://localhost/api/save-relay/backups/file?id=${FILE}`),
			)
		).status,
		404,
	);
});
