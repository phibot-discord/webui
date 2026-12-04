import assert from "node:assert/strict";
import test from "node:test";
import type { KvStore } from "./kv";
import type { PhiraR2Store } from "./phira-r2-cache";
import {
	fetchSuonasiCatalog,
	fetchSuonasiOfflineCover,
	fetchSuonasiPlayerScores,
	getSuonasiAccessToken,
	resetSuonasiCacheForTest,
	suonasiLegacyCoverR2Key,
} from "./suonasi-api";

function memStore(): KvStore {
	const map = new Map<string, string>();
	return {
		async get(key) {
			return map.get(key) ?? null;
		},
		async set(key, value) {
			map.set(key, typeof value === "string" ? value : JSON.stringify(value));
			return "OK";
		},
		async del(...keys) {
			let n = 0;
			for (const k of keys.flat()) {
				if (map.delete(k)) n += 1;
			}
			return n;
		},
		async ttlMs() {
			return -1;
		},
		async pointed() {
			return false;
		},
	};
}

function memR2(): PhiraR2Store {
	const map = new Map<string, Buffer>();
	return {
		async read(key) {
			return map.get(key);
		},
		async write(key, bytes) {
			map.set(key, Buffer.from(bytes));
		},
	};
}

const TEST_ENV = {
	SUONASI_BOT_ID: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
	SUONASI_BOT_SECRET:
		"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
	SUONASI_API_URL: "https://suonasi.test",
};

function futureIso(ms: number) {
	return new Date(Date.now() + ms).toISOString();
}

test("Suonasi auth caches token in KV, renews when expiring, and falls back to master secret", async () => {
	resetSuonasiCacheForTest();
	const store = memStore();
	const calls: string[] = [];

	const fetchFn: typeof fetch = async (input, init) => {
		const url = String(input);
		calls.push(url);
		if (url.endsWith("/api/bot/v1/auth/tokens")) {
			const body = JSON.parse(String(init?.body)) as Record<string, string>;
			assert.equal(body.bot_id, TEST_ENV.SUONASI_BOT_ID);
			assert.equal(body.bot_secret, TEST_ENV.SUONASI_BOT_SECRET);
			return Response.json(
				{
					access_token: "skbot_initial",
					client_id: TEST_ENV.SUONASI_BOT_ID,
					expires_at: futureIso(60 * 60 * 1000),
					renewal_token: "skbr_initial",
					renewal_expires_at: futureIso(7 * 24 * 60 * 60 * 1000),
					token_type: "Bearer",
				},
				{ status: 201 },
			);
		}
		if (url.endsWith("/api/bot/v1/auth/tokens/renew")) {
			return Response.json(
				{
					access_token: "skbot_renewed",
					client_id: TEST_ENV.SUONASI_BOT_ID,
					expires_at: futureIso(60 * 60 * 1000),
					renewal_token: "skbr_renewed",
					renewal_expires_at: futureIso(7 * 24 * 60 * 60 * 1000),
					token_type: "Bearer",
				},
				{ status: 200 },
			);
		}
		return new Response("not found", { status: 404 });
	};

	const t1 = await getSuonasiAccessToken({ fetchFn, store, env: TEST_ENV });
	assert.equal(t1, "skbot_initial");
	// Second call reuses memory token without hitting network
	const t2 = await getSuonasiAccessToken({ fetchFn, store, env: TEST_ENV });
	assert.equal(t2, "skbot_initial");
	assert.equal(calls.length, 1);

	// Simulate expired access token with valid renewal token in KV
	resetSuonasiCacheForTest();
	await store.set(
		"phi:suonasiBotToken:v1",
		JSON.stringify({
			botId: TEST_ENV.SUONASI_BOT_ID,
			accessToken: "skbot_old",
			expiresAtMs: Date.now() - 1000,
			renewalToken: "skbr_initial",
			renewalExpiresAtMs: Date.now() + 24 * 60 * 60 * 1000,
		}),
	);
	const t3 = await getSuonasiAccessToken({ fetchFn, store, env: TEST_ENV });
	assert.equal(t3, "skbot_renewed");
	assert.equal(calls[1], "https://suonasi.test/api/bot/v1/auth/tokens/renew");
});

test("fetchSuonasiCatalog paginates and retries cleanly on 409 cursor conflict", async () => {
	resetSuonasiCacheForTest();
	const store = memStore();
	let page2Attempts = 0;

	const fetchFn: typeof fetch = async (input) => {
		const url = String(input);
		if (url.endsWith("/api/bot/v1/auth/tokens")) {
			return Response.json(
				{
					access_token: "skbot_tok",
					client_id: TEST_ENV.SUONASI_BOT_ID,
					expires_at: futureIso(3600_000),
					renewal_token: "skbr_tok",
					renewal_expires_at: futureIso(86400_000),
					token_type: "Bearer",
				},
				{ status: 201 },
			);
		}
		if (url.includes("/api/bot/v1/charts") && !url.includes("cursor=")) {
			return Response.json({
				items: [
					{
						id: "10437",
						name: "End Time",
						difficulty: 17.5,
						badge: "AT Lv.16",
						cover_url: null,
						updated_at: "2026-10-18T18:05:15+08:00",
					},
				],
				next_cursor: "cur2",
				revision: 116,
				total: 2,
				version: "v1.10.1",
			});
		}
		if (url.includes("cursor=cur2")) {
			page2Attempts += 1;
			if (page2Attempts === 1) {
				return Response.json(
					{ error: { code: "conflict", message: "revision changed" } },
					{ status: 409 },
				);
			}
			return Response.json({
				items: [
					{
						id: "-50",
						name: "Offline Song",
						difficulty: 18.2,
						badge: "AT Lv.18",
						cover_url: "/api/bot/v1/offline-charts/-50/cover",
						updated_at: "2026-10-25T00:58:58+08:00",
					},
				],
				next_cursor: null,
				revision: 117,
				total: 2,
				version: "v1.10.2",
			});
		}
		return new Response("not found", { status: 404 });
	};

	const cat = await fetchSuonasiCatalog({ fetchFn, store, env: TEST_ENV });
	assert.equal(page2Attempts, 2);
	assert.equal(cat.revision, 117);
	assert.equal(cat.version, "v1.10.2");
	assert.equal(cat.charts.length, 2);
	assert.equal(cat.charts[0]?.isOffline, false);
	assert.equal(cat.charts[0]?.onlineChartId, 10437);
	assert.equal(cat.charts[1]?.isOffline, true);
	assert.equal(cat.charts[1]?.onlineChartId, null);
});

test("fetchSuonasiPlayerScores filters revoked entries and normalizes accuracy", async () => {
	resetSuonasiCacheForTest();
	const store = memStore();
	const fetchFn: typeof fetch = async (input) => {
		const url = String(input);
		if (url.endsWith("/api/bot/v1/auth/tokens")) {
			return Response.json(
				{
					access_token: "skbot_tok",
					client_id: TEST_ENV.SUONASI_BOT_ID,
					expires_at: futureIso(3600_000),
					renewal_token: "skbr_tok",
					renewal_expires_at: futureIso(86400_000),
					token_type: "Bearer",
				},
				{ status: 201 },
			);
		}
		return Response.json({
			user_id: "2110584",
			player_revision: 5,
			catalog_revision: 116,
			records: [
				{
					id: 1,
					chart_id: "46403",
					source: "phira",
					source_record_id: "195706476",
					score: 980_000,
					accuracy: 0.995,
					played_at: "2026-10-01T00:00:00Z",
					revoked_at: null,
				},
				{
					id: 2,
					chart_id: "-1",
					source: "manual",
					source_record_id: "m1",
					score: 950_000,
					accuracy: 0.98,
					played_at: null,
					revoked_at: null,
				},
				{
					id: 3,
					chart_id: "-1",
					source: "manual",
					source_record_id: "m2",
					score: 990_000,
					accuracy: 0.995,
					played_at: null,
					revoked_at: null,
				},
				{
					id: 4,
					chart_id: "-2",
					source: "manual",
					source_record_id: "m3",
					score: 1_000_000,
					accuracy: 1,
					played_at: null,
					revoked_at: "2026-10-02T00:00:00Z",
				},
			],
		});
	};

	const out = await fetchSuonasiPlayerScores(2110584, {
		fetchFn,
		store,
		env: TEST_ENV,
	});
	assert.equal(out.phiraRecords.length, 1);
	assert.equal(out.phiraRecords[0]?.phiraRecordId, 195706476);
	assert.equal(out.manualRecords["-1"]?.score, 990_000);
	assert.equal(out.manualRecords["-1"]?.accuracy, 99.5);
	assert.equal(out.manualRecords["-2"], undefined);
});

test("fetchSuonasiOfflineCover validates magic bytes and caches in R2", async () => {
	resetSuonasiCacheForTest();
	const store = memStore();
	const r2 = memR2();
	let coverCalls = 0;
	const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

	const fetchFn: typeof fetch = async (input, init) => {
		const url = String(input);
		if (url.endsWith("/api/bot/v1/auth/tokens")) {
			return Response.json(
				{
					access_token: "skbot_tok",
					client_id: TEST_ENV.SUONASI_BOT_ID,
					expires_at: futureIso(3600_000),
					renewal_token: "skbr_tok",
					renewal_expires_at: futureIso(86400_000),
					token_type: "Bearer",
				},
				{ status: 201 },
			);
		}
		if (url.endsWith("/api/bot/v1/offline-charts/-50/cover")) {
			coverCalls += 1;
			const auth = (init?.headers as Record<string, string>)?.Authorization;
			assert.equal(auth, "Bearer skbot_tok");
			return new Response(jpegBytes, {
				status: 200,
				headers: { "Content-Type": "image/jpeg" },
			});
		}
		return new Response("not found", { status: 404 });
	};

	const first = await fetchSuonasiOfflineCover(
		"/api/bot/v1/offline-charts/-50/cover",
		{ fetchFn, store, r2, env: TEST_ENV },
	);
	assert.ok(first);
	assert.equal(first.mime, "image/jpeg");
	assert.equal(coverCalls, 1);

	const second = await fetchSuonasiOfflineCover(
		"/api/bot/v1/offline-charts/-50/cover",
		{ fetchFn, store, r2, env: TEST_ENV },
	);
	assert.ok(second);
	assert.equal(coverCalls, 1);
});

test("fetchSuonasiOfflineCover serves legacy IPA covers straight from R2", async () => {
	const r2 = memR2();
	const webpBytes = Buffer.from([
		0x52, 0x49, 0x46, 0x46, 0x20, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
	]);
	const key = suonasiLegacyCoverR2Key("94169124");
	await r2.write(key, webpBytes, "image/webp");

	let networkCalls = 0;
	const got = await fetchSuonasiOfflineCover(
		"charts/SuddeИDeath/94169124.jpg",
		{
			r2,
			fetchFn: async () => {
				networkCalls += 1;
				return new Response("unexpected", { status: 500 });
			},
		},
	);
	assert.ok(got);
	assert.equal(got.mime, "image/webp");
	assert.equal(got.r2Key, key);
	assert.equal(networkCalls, 0);
});
