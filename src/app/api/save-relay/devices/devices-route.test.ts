import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { setSessionForTest } from "@/auth";
import { setRequestLocaleForTest } from "@/i18n/server";
import { resetRateLimitForTest } from "@/server/rate-limit";
import { GET, POST } from "./route";

const KEY = "k".repeat(32);
const DISCORD_ID = "123456789012345678";
const CONFIG =
	"[Interface]\nPrivateKey = x\n\n[Peer]\nEndpoint = relay.example:51000\n";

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
	reply = () =>
		Response.json({
			devices: [
				{
					id: "tunnel-1",
					device: "Pixel",
					assignedAt: "2026-12-01T12:00:00.000Z",
					expiresAt: "2026-12-01T15:00:00.000Z",
					config: CONFIG,
				},
			],
			max: 5,
			now: "2026-12-01T12:00:00.000Z",
			leaseMinutes: 180,
		});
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

const add = (body: unknown) =>
	POST(
		new Request("http://localhost/api/save-relay/devices", {
			method: "POST",
			body: JSON.stringify(body),
		}),
	);

test("a signed-in Discord user gets their running tunnels, each with a QR code and when it expires by the relay's clock, asked for with the shared key", async () => {
	const res = await GET();
	assert.equal(res.status, 200);
	const body = (await res.json()) as {
		devices: {
			device: string;
			config: string;
			qr: string;
			expiresAt: string;
		}[];
		max: number;
		now: string;
		leaseMinutes: number;
	};
	assert.equal(body.max, 5);
	assert.deepEqual(
		[body.devices[0]?.expiresAt, body.now, body.leaseMinutes],
		["2026-12-01T15:00:00.000Z", "2026-12-01T12:00:00.000Z", 180],
	);
	assert.equal(body.devices[0]?.config, CONFIG);
	assert.match(body.devices[0]?.qr ?? "", /^data:image\/png;base64,iVBOR/);
	assert.deepEqual(calls, [
		{
			url: `https://sync.example/relay/devices?discordId=${DISCORD_ID}&backups=1`,
			method: "GET",
			auth: `Bearer ${KEY}`,
			body: undefined,
		},
	]);
});

test("adding a device sends its trimmed name under the signed-in account, never one from the request", async () => {
	const res = await add({ device: "  Pixel  ", discordId: "999999999999" });
	assert.equal(res.status, 200);
	assert.deepEqual(calls[0]?.body, { discordId: DISCORD_ID, device: "Pixel" });
	assert.equal((await add({ device: "   " })).status, 400);
	assert.equal(calls.length, 1);
});

test("nobody signed in, a TapTap sign-in and an unconfigured server are refused before the relay is asked", async () => {
	setSessionForTest(null);
	assert.equal((await GET()).status, 401);
	setSessionForTest("tap:abcdef");
	assert.equal((await GET()).status, 403);
	assert.equal((await add({ device: "Pixel" })).status, 403);
	setSessionForTest(DISCORD_ID);
	delete process.env.PHI_CLOUD_SYNC_KEY;
	assert.equal((await GET()).status, 404);
	assert.equal(calls.length, 0);
});

test("the relay's own refusals keep their code and status, a full pool says how long to wait, and anything else reads as unavailable", async () => {
	reply = () => Response.json({ code: "device_limit" }, { status: 409 });
	const limit = await add({ device: "Sixth" });
	assert.deepEqual(
		[limit.status, ((await limit.json()) as { code: string }).code],
		[409, "device_limit"],
	);
	reply = () => Response.json({ code: "relay_full" }, { status: 503 });
	assert.equal((await add({ device: "Late" })).status, 503);
	reply = () =>
		Response.json(
			{
				code: "relay_full",
				now: "2026-12-01T12:00:00.000Z",
				retryAt: "2026-12-01T12:41:30.000Z",
			},
			{ status: 503 },
		);
	const busy = await add({ device: "Late" });
	assert.deepEqual(
		[busy.status, await busy.json()],
		[503, { error: "relay_full", code: "relay_full", retryMinutes: 42 }],
	);
	reply = () => new Response("<html>blocked</html>", { status: 403 });
	const odd = await GET();
	assert.deepEqual(
		[odd.status, ((await odd.json()) as { code: string }).code],
		[502, "relay_unavailable"],
	);
	reply = () => {
		throw new Error("network down");
	};
	assert.equal((await GET()).status, 502);
});
