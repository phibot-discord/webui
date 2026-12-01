import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import {
	cloudSyncBase,
	cloudSyncFetch,
	cloudSyncUrl,
	isCloudSyncToken,
} from "./cloud-sync";
import { PhigrosUser } from "./phigros";
import { checkSaveUrl } from "./save-host";
import { setTapHttpForTest } from "./tapapi";

const CS_TOKEN = `CS${"a1".repeat(11)}b`;
const TAP_TOKEN = "abcdefghijklmnopqrstuvwxy";
const TAP_CN = "https://rak3ffdi.cloud.tds1.tapapis.cn/1.1";

afterEach(() => {
	delete process.env.PHI_CLOUD_SYNC_URL;
	setTapHttpForTest();
});

type Call = { url: string; session: string | null };

function stub(): Call[] {
	const calls: Call[] = [];
	setTapHttpForTest(async (url, init = {}) => {
		calls.push({
			url: String(url),
			session: new Headers(init.headers as HeadersInit).get("x-lc-session"),
		});
		return String(url).endsWith("/users/me")
			? Response.json({ objectId: "u1" })
			: Response.json({ results: [] });
	});
	return calls;
}

async function readAs(token: string, global: boolean): Promise<Call[]> {
	const calls = stub();
	await assert.rejects(new PhigrosUser(token, global).getSaveInfo());
	return calls;
}

test("a cloud-sync session token is CS followed by 23 lowercase alphanumerics", () => {
	assert.equal(isCloudSyncToken(CS_TOKEN), true);
	for (const not of [
		TAP_TOKEN,
		CS_TOKEN.toLowerCase(),
		CS_TOKEN.slice(1),
		`${CS_TOKEN}a`,
		`CS${"A".repeat(23)}`,
		"",
		undefined,
		25,
	])
		assert.equal(isCloudSyncToken(not), false, String(not));
});

test("a cloud-sync session is read from the configured server in either region", async () => {
	process.env.PHI_CLOUD_SYNC_URL = "https://sync.example/";
	assert.equal(cloudSyncBase(CS_TOKEN), "https://sync.example/1.1");
	for (const global of [false, true]) {
		const calls = await readAs(CS_TOKEN, global);
		assert.equal(calls[0]?.url, "https://sync.example/1.1/users/me");
		assert.match(
			calls[1]?.url ?? "",
			/^https:\/\/sync\.example\/1\.1\/gamesaves\/\?/,
		);
		assert.deepEqual(
			calls.map((c) => c.session),
			[CS_TOKEN, CS_TOKEN],
		);
	}
});

test("a TapTap session never goes to the cloud-sync server, and a cloud-sync one goes to TapTap when none is configured", async () => {
	assert.equal((await readAs(CS_TOKEN, false))[0]?.url, `${TAP_CN}/users/me`);
	process.env.PHI_CLOUD_SYNC_URL = "https://sync.example";
	assert.equal(cloudSyncBase(TAP_TOKEN), undefined);
	assert.equal((await readAs(TAP_TOKEN, false))[0]?.url, `${TAP_CN}/users/me`);
});

test("the cloud-sync host is a save host even when an allowlist does not name it", () => {
	const allow = ["tapfiles.cn"];
	const url = "https://sync.example/f/gamesaves/0123/.save";
	assert.equal(checkSaveUrl(url, allow).ok, false);
	process.env.PHI_CLOUD_SYNC_URL = "https://sync.example";
	assert.equal(checkSaveUrl(url, allow).ok, true);
	assert.equal(checkSaveUrl("https://files.sync.example/x", allow).ok, false);
	assert.equal(checkSaveUrl("https://other.example/x", allow).ok, false);
});

test("a LeanCloud query for the cloud-sync server is packed into one parameter a firewall does not read as an attack, and no other URL is touched", () => {
	const before = process.env.PHI_CLOUD_SYNC_URL;
	process.env.PHI_CLOUD_SYNC_URL = "https://sync.example/";
	try {
		const query = `skip=0&limit=100&where=${encodeURIComponent('{"user":{"__type":"Pointer","className":"_User","objectId":"0123456789abcdef01234567"}}')}&include=gameFile`;
		const packed = cloudSyncUrl(`https://sync.example/1.1/gamesaves/?${query}`);
		const [path, q64] = packed.split("?q64=");
		assert.equal(path, "https://sync.example/1.1/gamesaves/");
		assert.match(q64 ?? "", /^[A-Za-z0-9_-]+$/);
		assert.equal(Buffer.from(q64 ?? "", "base64url").toString(), query);
		for (const other of [
			"https://sync.example/1.1/users/me",
			`https://rak3ffdi.cloud.tds1.tapapis.cn/1.1/gamesaves/?${query}`,
			`https://sync.example/relay/devices?discordId=1`,
		])
			assert.equal(cloudSyncUrl(other), other);
		delete process.env.PHI_CLOUD_SYNC_URL;
		assert.equal(
			cloudSyncUrl(`https://sync.example/1.1/gamesaves/?${query}`),
			`https://sync.example/1.1/gamesaves/?${query}`,
		);
	} finally {
		if (before === undefined) delete process.env.PHI_CLOUD_SYNC_URL;
		else process.env.PHI_CLOUD_SYNC_URL = before;
	}
});

test("a request to the cloud-sync server gives up after 15 seconds, or after the time it is given", async () => {
	process.env.PHI_CLOUD_SYNC_URL = "https://sync.example";
	process.env.PHI_CLOUD_SYNC_KEY = "k".repeat(32);
	const realFetch = globalThis.fetch;
	const realTimeout = AbortSignal.timeout;
	const waits: number[] = [];
	AbortSignal.timeout = (ms) => {
		waits.push(ms);
		return realTimeout.call(AbortSignal, ms);
	};
	globalThis.fetch = (async () => new Response("{}")) as typeof fetch;
	try {
		await cloudSyncFetch("/relay/devices");
		await cloudSyncFetch("/bind/session", { timeoutMs: 4_000 });
		assert.deepEqual(waits, [15_000, 4_000]);
	} finally {
		AbortSignal.timeout = realTimeout;
		globalThis.fetch = realFetch;
		delete process.env.PHI_CLOUD_SYNC_KEY;
	}
});
