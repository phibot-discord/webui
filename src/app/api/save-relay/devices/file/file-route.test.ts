import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { setSessionForTest } from "@/auth";
import { setRequestLocaleForTest } from "@/i18n/server";
import { GET } from "./route";

const KEY = "k".repeat(32);
const DISCORD_ID = "123456789012345678";
const CONFIG =
	"[Interface]\nPrivateKey = x\n\n[Peer]\nEndpoint = relay.example:21000\n";

let asked: string[] = [];
const realFetch = globalThis.fetch;

beforeEach(() => {
	asked = [];
	process.env.PHI_CLOUD_SYNC_KEY = KEY;
	process.env.PHI_CLOUD_SYNC_URL = "https://sync.example";
	setRequestLocaleForTest("en");
	setSessionForTest(DISCORD_ID);
	globalThis.fetch = (async (input: RequestInfo | URL) => {
		asked.push(String(input));
		return Response.json({
			devices: [
				{
					id: "tunnel+1/=",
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
	}) as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = realFetch;
	delete process.env.PHI_CLOUD_SYNC_KEY;
	delete process.env.PHI_CLOUD_SYNC_URL;
	setSessionForTest();
	setRequestLocaleForTest();
});

const file = (query: string) =>
	GET(new Request(`http://localhost/api/save-relay/devices/file${query}`));

test("a running tunnel of the signed-in account downloads as a WireGuard file", async () => {
	const id = encodeURIComponent("tunnel+1/=");
	const res = await file(`?id=${id}`);
	assert.equal(res.status, 200);
	assert.equal(await res.text(), CONFIG);
	assert.equal(
		res.headers.get("content-disposition"),
		'attachment; filename="phibot-save.conf"',
	);
	assert.equal(res.headers.get("cache-control"), "private, no-store");
	assert.deepEqual(asked, [
		`https://sync.example/relay/devices?discordId=${DISCORD_ID}`,
	]);
});

test("a tunnel that is not this account's, or whose time is up, is not found", async () => {
	assert.equal((await file("?id=someone-elses")).status, 404);
	assert.equal((await file("")).status, 404);
});

test("nobody signed in, a TapTap sign-in and an unconfigured server get no file, and the relay is not asked", async () => {
	setSessionForTest(null);
	assert.equal((await file("?id=x")).status, 401);
	setSessionForTest("tap:abcdef");
	assert.equal((await file("?id=x")).status, 403);
	setSessionForTest(DISCORD_ID);
	delete process.env.PHI_CLOUD_SYNC_KEY;
	assert.equal((await file("?id=x")).status, 404);
	assert.equal(asked.length, 0);
});
