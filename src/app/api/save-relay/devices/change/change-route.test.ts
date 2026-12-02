import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { setSessionForTest } from "@/auth";
import { setRequestLocaleForTest } from "@/i18n/server";
import { resetRateLimitForTest } from "@/server/rate-limit";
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

const TUNNEL = `${"A".repeat(43)}=`;
const listing = (expiresAt: string) =>
	Response.json({
		devices: [
			{
				id: TUNNEL,
				device: "Pixel",
				port: 21003,
				assignedAt: "2026-11-01T12:00:00.000Z",
				expiresAt,
				renewedAt: "2026-12-02T12:00:00.000Z",
				lastUsedAt: "2026-12-02T11:30:00.000Z",
				config: "[Interface]\nPrivateKey = x\n",
			},
		],
		max: 5,
		now: "2026-12-02T12:00:00.000Z",
		leaseMinutes: 43200,
		renewMinutes: 7200,
	});

const send = (body: unknown) =>
	POST(
		new Request("http://localhost/api/save-relay/devices/change", {
			method: "POST",
			body: JSON.stringify(body),
		}),
	);

test("a renewal goes to the Worker under the signed-in account and answers with the tunnels and the reminder cookie", async () => {
	reply = () => listing("2027-01-01T12:00:00.000Z");
	const res = await send({ action: "renew", id: TUNNEL, discordId: "999" });
	assert.equal(res.status, 200);
	assert.deepEqual(calls, [
		{
			url: "https://sync.example/relay/devices/renew",
			method: "POST",
			auth: `Bearer ${KEY}`,
			body: { discordId: DISCORD_ID, id: TUNNEL },
		},
	]);
	const body = (await res.json()) as {
		devices: { port: number; lastUsedAt: string; qr: string }[];
		renewMinutes: number;
	};
	assert.deepEqual(
		[body.devices[0]?.port, body.devices[0]?.lastUsedAt, body.renewMinutes],
		[21003, "2026-12-02T11:30:00.000Z", 7200],
	);
	assert.match(body.devices[0]?.qr ?? "", /^data:image\/png;base64,/);
	assert.match(
		res.headers.get("set-cookie") ?? "",
		new RegExp(
			`^phi-tunnel-end=${Date.parse("2027-01-01T12:00:00.000Z")}; Max-Age=\\d+; Path=/; SameSite=Lax`,
		),
	);
});

test("a rename carries the trimmed name, and only the three changes with a real key are passed on", async () => {
	reply = () => listing("2027-01-01T12:00:00.000Z");
	assert.equal(
		(await send({ action: "rename", id: TUNNEL, device: "  Tablet  " })).status,
		200,
	);
	assert.deepEqual(calls[0]?.body, {
		discordId: DISCORD_ID,
		id: TUNNEL,
		device: "Tablet",
	});
	for (const bad of [
		{ action: "rename", id: TUNNEL, device: " " },
		{ action: "delete", id: TUNNEL },
		{ action: "renew", id: "short" },
		{ action: "revoke" },
	])
		assert.equal((await send(bad)).status, 400, JSON.stringify(bad));
	assert.equal(calls.length, 1);
});

test("the Worker's refusals keep their code, and a renewal asked for too early says from when", async () => {
	reply = () =>
		Response.json(
			{
				code: "not_yet",
				now: "2026-12-02T12:00:00.000Z",
				renewAt: "2026-12-27T12:00:00.000Z",
			},
			{ status: 409 },
		);
	const early = await send({ action: "renew", id: TUNNEL });
	assert.deepEqual(
		[early.status, await early.json()],
		[
			409,
			{
				error: "not_yet",
				code: "not_yet",
				renewAt: "2026-12-27T12:00:00.000Z",
			},
		],
	);
	reply = () => Response.json({ code: "name_taken" }, { status: 409 });
	const taken = await send({ action: "rename", id: TUNNEL, device: "Pixel" });
	assert.deepEqual(
		[taken.status, ((await taken.json()) as { code: string }).code],
		[409, "name_taken"],
	);
	reply = () => Response.json({ code: "no_tunnel" }, { status: 404 });
	assert.equal((await send({ action: "revoke", id: TUNNEL })).status, 404);
	setSessionForTest("tap:abcdef");
	assert.equal((await send({ action: "revoke", id: TUNNEL })).status, 403);
});
