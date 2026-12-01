import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import JSZip from "jszip";
import { SAVE_ENTRIES } from "@/phi/lib/cloud-save";
import { kvKey } from "@/phi/lib/const";
import { Save } from "@/phi/lib/save";
import { resetSaveBlobMemForTest } from "@/phi/lib/saves";
import { setTapHttpForTest } from "@/phi/lib/tapapi";
import {
	boundAccount,
	boundAsFrom,
	connectMigrateToken,
	connectPhibot,
	runMigrate,
} from "./migrate";
import { markSongInfoReadyForTest } from "./song-info";

const KEY = "k".repeat(32);
const DISCORD_ID = "123456789012345678";
const CN_A = "cnA".padEnd(25, "0");
const CN_B = "cnB".padEnd(25, "0");
const PB = `CS${"p".repeat(23)}`;
const CN = "https://rak3ffdi.cloud.tds1.tapapis.cn/1.1";
const SYNC = "https://sync.example";
const FILES = "https://files.example.com/saves";

function summary(rank: number, rks: number, gameVersion: number): string {
	const b = Buffer.alloc(1 + 2 + 4 + 1 + 1 + 24);
	b[0] = 6;
	b.writeUInt16LE(rank, 1);
	b.writeFloatLE(rks, 3);
	b[7] = gameVersion;
	b[8] = 0;
	return b.toString("base64");
}

const CN_SUMMARY = summary(312, 12.5, 118);

type Row = {
	objectId: string;
	name?: string;
	summary: string;
	modifiedAt: { iso: string };
	gameFile: { objectId: string; url: string };
};
type Account = { userId: string; nickname: string; rows: Row[] };

const kv = new Map<string, string>();
const db = {
	get: async (key: string) => kv.get(key),
	set: async (key: string, value: string) => {
		kv.set(key, value);
	},
	del: async (...keys: string[]) => {
		for (const k of keys) kv.delete(k);
		return keys.length;
	},
};
const store = {
	...db,
	set: async (key: string, value: string, opts?: { nx?: boolean }) => {
		if (opts?.nx && kv.has(key)) return null;
		kv.set(key, value);
		return "OK";
	},
};
(globalThis as Record<string, unknown>).__phiDataHost = Promise.resolve({
	db,
	store,
	rt: {
		Save,
		store: {
			getSessionToken: (userId: string) => db.get(kvKey("userToken", userId)),
			isSessionTokenBanned: async () => false,
		},
	},
	lib: {},
});

let taptap: Map<string, Account>;
let phibot: Account;
let phibotHasAccount: boolean;
let files: Map<string, Buffer>;
let calls: { method: string; url: string; body?: unknown }[] = [];
let asked: {
	method: string;
	url: string;
	auth: string | null;
	body?: unknown;
}[] = [];
let cnZip: Buffer;
let seq = 0;
const realFetch = globalThis.fetch;

function bind(userId: string, token: string) {
	kv.set(kvKey("userToken", userId), token);
	kv.set(
		kvKey("save", token),
		JSON.stringify({ session: token, global: false, saveInfo: {} }),
	);
}

function ok<T extends object>(result: T): Exclude<T, { error: unknown }> {
	assert.ok(!("error" in result), JSON.stringify(result));
	return result as Exclude<T, { error: unknown }>;
}

beforeEach(async () => {
	kv.clear();
	resetSaveBlobMemForTest();
	markSongInfoReadyForTest();
	calls = [];
	asked = [];
	seq = 0;
	process.env.PHI_CLOUD_SYNC_KEY = KEY;
	process.env.PHI_CLOUD_SYNC_URL = SYNC;
	const zip = new JSZip();
	for (const name of SAVE_ENTRIES) zip.file(name, Buffer.from(`cn:${name}`));
	cnZip = await zip.generateAsync({ type: "nodebuffer" });
	files = new Map([["cnFile", cnZip]]);
	const row: Row = {
		objectId: "cnRow",
		name: "save",
		summary: CN_SUMMARY,
		modifiedAt: { iso: "2026-09-01T00:00:00.000Z" },
		gameFile: { objectId: "cnFile", url: `${FILES}/cnFile` },
	};
	taptap = new Map([
		[CN_A, { userId: "cnUserA", nickname: "CN Player", rows: [row] }],
		[CN_B, { userId: "cnUserB", nickname: "CN Other", rows: [] }],
	]);
	phibot = { userId: "pbUser", nickname: "Yue", rows: [] };
	phibotHasAccount = true;
	globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = String(input);
		asked.push({
			method: init?.method ?? "GET",
			url,
			auth: new Headers(init?.headers).get("authorization"),
			body: init?.body ? JSON.parse(String(init.body)) : undefined,
		});
		if (url === `${SYNC}/bind/account`)
			return Response.json({ sessionToken: PB });
		if (url.startsWith(`${SYNC}/bind/session`))
			return phibotHasAccount && phibot.rows.length
				? Response.json({ sessionToken: PB })
				: Response.json({ code: "no_save" }, { status: 404 });
		return Response.json({ code: "not_found" }, { status: 404 });
	}) as typeof fetch;
	setTapHttpForTest(async (url, init = {}) => {
		const u = new URL(String(url));
		const method = String(init.method ?? "GET");
		calls.push({ method, url: u.href, body: init.body });
		const json = (v: unknown, status = 200) =>
			new Response(JSON.stringify(v), { status });
		const session = (init.headers as Record<string, string> | undefined)?.[
			"X-LC-Session"
		];
		const lean = u.href.startsWith(`${CN}/`)
			? { path: u.href.slice(CN.length), account: taptap.get(session ?? "") }
			: u.href.startsWith(`${SYNC}/1.1/`)
				? {
						path: u.href.slice(`${SYNC}/1.1`.length),
						account: session === PB ? phibot : undefined,
					}
				: undefined;
		if (lean) {
			const { path, account } = lean;
			if (!account)
				return json({ code: 211, error: "Could not find user." }, 400);
			if (path === "/users/me")
				return json({ objectId: account.userId, nickname: account.nickname });
			if (path.startsWith("/gamesaves/?") && method === "GET")
				return json({ results: account.rows });
			if (path === "/fileTokens") {
				const id = `pbFile${++seq}`;
				return json({
					objectId: id,
					token: `${id}.secret`,
					provider: "s3",
					mime_type: "application/octet-stream",
					upload_url: `${SYNC}/_upload/${id}.secret`,
				});
			}
			if (path === "/fileCallback") return json({});
			if (path.startsWith("/classes/_GameSave")) {
				const sent = JSON.parse(String(init.body)) as {
					name?: string;
					summary: string;
					modifiedAt: { iso: string };
					gameFile: { objectId: string };
				};
				const made = (id: string): Row => ({
					objectId: id,
					name: sent.name,
					summary: sent.summary,
					modifiedAt: sent.modifiedAt,
					gameFile: {
						objectId: sent.gameFile.objectId,
						url: `${SYNC}/f/${sent.gameFile.objectId}/gamesaves/key/.save`,
					},
				});
				if (method === "POST" && path === "/classes/_GameSave") {
					const id = `pbRow${++seq}`;
					account.rows.push(made(id));
					return json({ objectId: id }, 201);
				}
			}
		}
		if (u.href.startsWith(`${SYNC}/_upload/`) && method === "PUT") {
			const id = u.pathname.split("/").at(-1)?.split(".")[0] ?? "";
			files.set(id, Buffer.from(init.body as Uint8Array));
			return new Response(null, { status: 200 });
		}
		if (u.href.startsWith(`${SYNC}/f/`)) {
			const bytes = files.get(u.pathname.split("/")[2] ?? "");
			if (bytes) return new Response(new Uint8Array(bytes));
		}
		if (u.href.startsWith(`${FILES}/`)) {
			const bytes = files.get(u.pathname.split("/").at(-1) ?? "");
			if (bytes) return new Response(new Uint8Array(bytes));
		}
		return json({ error: `unexpected ${method} ${u.href}` }, 404);
	});
});

afterEach(() => {
	globalThis.fetch = realFetch;
	setTapHttpForTest();
	delete process.env.PHI_CLOUD_SYNC_KEY;
	delete process.env.PHI_CLOUD_SYNC_URL;
});

test("an official CN save is copied to PhiBot Save, into the account of this Discord login", async () => {
	bind(DISCORD_ID, CN_A);
	const from = ok(await boundAsFrom(DISCORD_ID));
	assert.equal(from.side.server, "cn");

	const ready = ok(await connectPhibot(DISCORD_ID, "to", "Yue"));
	assert.equal(ready.side.server, "phibot");
	assert.equal(ready.preview?.from.server, "cn");
	assert.equal(ready.preview?.to.hasSave, false);
	assert.deepEqual(asked, [
		{
			method: "POST",
			url: `${SYNC}/bind/account`,
			auth: `Bearer ${KEY}`,
			body: { discordId: DISCORD_ID, name: "Yue" },
		},
	]);
	assert.ok(
		!JSON.stringify([from, ready]).includes(PB),
		"the PhiBot session stays server-side",
	);

	const done = ok(await runMigrate(DISCORD_ID));
	assert.equal(done.status, "done");
	assert.equal(done.to.server, "phibot");
	assert.equal(done.to.rks, 12.5);
	assert.equal(done.bindOffer, "ask");
	const upload = calls.find(
		(c) => c.method === "PUT" && c.url.startsWith(`${SYNC}/_upload/`),
	);
	assert.deepEqual(Buffer.from(upload?.body as Uint8Array), cnZip);
	const written = calls.filter(
		(c) => c.method !== "GET" && c.url.includes("/classes/_GameSave"),
	);
	assert.deepEqual(
		written.map((c) => `${c.method} ${c.url}`),
		[`POST ${SYNC}/1.1/classes/_GameSave`],
	);
	assert.equal(phibot.rows[0]?.summary, CN_SUMMARY);
	assert.ok(
		!calls.some((c) => c.method !== "GET" && c.url.startsWith(CN)),
		"the official save is only read",
	);
	assert.ok(
		calls.some((c) => /\/gamesaves\/\?q64=[A-Za-z0-9_-]+$/.test(c.url)),
		"PhiBot Save is asked with its query packed",
	);
});

test("a save on PhiBot Save can be the From side, and both sides say where they are", async () => {
	phibot.rows.push({
		objectId: "pbRow0",
		name: "save",
		summary: CN_SUMMARY,
		modifiedAt: { iso: "2026-11-01T00:00:00.000Z" },
		gameFile: {
			objectId: "cnFile",
			url: `${SYNC}/f/cnFile/gamesaves/key/.save`,
		},
	});
	const from = ok(await connectPhibot(DISCORD_ID, "from"));
	assert.equal(from.side.server, "phibot");
	assert.equal(asked[0]?.url, `${SYNC}/bind/session?discordId=${DISCORD_ID}`);
	const ready = ok(await connectMigrateToken(DISCORD_ID, "to", CN_B, "cn"));
	assert.deepEqual(
		[ready.preview?.from.server, ready.preview?.to.server],
		["phibot", "cn"],
	);
});

test("PhiBot Save as From needs a save there, and nobody is given an account for asking", async () => {
	assert.deepEqual(await connectPhibot(DISCORD_ID, "from"), {
		error: "migrate_no_source_save",
		status: 409,
	});
	assert.ok(!asked.some((a) => a.url.endsWith("/bind/account")));
});

test("a TapTap sign-in, or a site without PhiBot Save, has no such side", async () => {
	assert.deepEqual(await connectPhibot("tap:abcdef", "to"), {
		error: "migrate_rejected",
		status: 400,
	});
	delete process.env.PHI_CLOUD_SYNC_KEY;
	const off = await connectPhibot(DISCORD_ID, "to");
	assert.equal("error" in off && off.error, "migrate_rejected");
	assert.equal(asked.length, 0);
});

test("a login bound to a PhiBot save shows as PhiBot Save, not as the CN server", async () => {
	bind(DISCORD_ID, PB);
	assert.equal((await boundAccount(DISCORD_ID))?.server, "phibot");
	bind("u2", CN_A);
	assert.equal((await boundAccount("u2"))?.server, "cn");
});
