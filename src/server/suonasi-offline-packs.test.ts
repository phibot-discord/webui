import assert from "node:assert/strict";
import test from "node:test";
import { suonasiOfflineDownloadPath } from "@/lib/phira-community";
import type { KvStore } from "./kv";
import { resetSuonasiCacheForTest } from "./suonasi-api";
import {
	attachmentDisposition,
	listSuonasiOfflinePacks,
	type OfflinePackR2Ops,
	resetSuonasiOfflinePacksForTest,
	resolveSuonasiOfflinePack,
	suonasiOfflinePackR2Key,
} from "./suonasi-offline-packs";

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

const TEST_ENV = {
	SUONASI_BOT_ID: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
	SUONASI_BOT_SECRET:
		"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
	SUONASI_API_URL: "https://suonasi.test",
};

const VALID_ZIP = Buffer.from([
	0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00, 0x00, 0x00,
]);

test("suonasiOfflineDownloadPath and suonasiOfflinePackR2Key normalize and scope keys", () => {
	assert.equal(
		suonasiOfflineDownloadPath("/api/bot/v1/offline-charts/-50/download"),
		"/api/bot/v1/offline-charts/-50/download",
	);
	assert.equal(
		suonasiOfflineDownloadPath("/api/v3/offline-charts/-50/download"),
		"/api/bot/v1/offline-charts/-50/download",
	);
	assert.equal(suonasiOfflineDownloadPath("https://evil.example/a.zip"), null);
	assert.equal(suonasiOfflineDownloadPath("charts/foo/bar.zip"), null);

	const k1 = suonasiOfflinePackR2Key("-50", "2026-10-25T00:58:58Z");
	const k2 = suonasiOfflinePackR2Key("-50", "2026-10-26T00:00:00Z");
	assert.match(k1, /^phira-cache\/offline-packs\/-50-[0-9a-f]{16}\.zip$/);
	assert.notEqual(k1, k2);
	assert.match(
		attachmentDisposition('黎命に殉ず "v1".zip'),
		/^attachment; filename=".*"; filename\*=UTF-8''/,
	);
});

test("listSuonasiOfflinePacks and resolveSuonasiOfflinePack mirror packs into R2 once and reuse cache", async () => {
	resetSuonasiCacheForTest();
	resetSuonasiOfflinePacksForTest();
	const store = memStore();
	const r2Objects = new Map<
		string,
		{ body: Buffer; contentType: string; contentDisposition: string }
	>();
	let headCalls = 0;
	let downloadCalls = 0;

	const r2: OfflinePackR2Ops = {
		writable: true,
		publicUrl: (key) => `https://cdn.phibot.dev/${key}?v=1`,
		head: async (key) => {
			headCalls += 1;
			return r2Objects.has(key);
		},
		put: async (key, body, contentType, contentDisposition) => {
			r2Objects.set(key, {
				body: Buffer.from(body),
				contentType,
				contentDisposition,
			});
		},
	};

	const fetchFn: typeof fetch = async (input) => {
		const url = new URL(String(input));
		if (url.pathname === "/api/bot/v1/auth/tokens") {
			return Response.json(
				{
					access_token: "skbot_tok",
					expires_at: new Date(Date.now() + 3_600_000).toISOString(),
					renewal_token: "skbr_tok",
					renewal_expires_at: new Date(Date.now() + 86_400_000).toISOString(),
				},
				{ status: 201 },
			);
		}
		if (url.pathname === "/api/bot/v1/charts") {
			return Response.json({
				revision: 116,
				version: "v1.10.1",
				total: 3,
				next_cursor: null,
				items: [
					{
						id: "-1",
						name: "Legacy Offline",
						difficulty: 18.5,
						badge: "AT Lv.18",
						cover_url: "charts/Legacy/cover.jpg",
						updated_at: "2026-10-18T00:00:00Z",
					},
					{
						id: "-50",
						name: "黎命に殉ず",
						difficulty: 18.2,
						badge: "",
						cover_url: "/api/bot/v1/offline-charts/-50/cover",
						updated_at: "2026-10-25T00:58:58Z",
					},
					{
						id: "-66",
						name: "Xéroa",
						difficulty: 18.8,
						badge: "AT Lv.18",
						cover_url: "/api/bot/v1/offline-charts/-66/cover",
						updated_at: "2026-11-01T16:35:58Z",
					},
				],
			});
		}
		if (url.pathname === "/api/bot/v1/offline-charts/-50") {
			return Response.json({
				chart: {
					id: "-50",
					name: "黎命に殉ず",
					difficulty: 18.2,
					badge: "",
					cover_url: "/api/bot/v1/offline-charts/-50/cover",
					updated_at: "2026-10-25T00:58:58Z",
				},
				number: 3,
				filename: "黎命に殉ず.zip",
				size: VALID_ZIP.byteLength,
				download_url: "/api/bot/v1/offline-charts/-50/download",
				cover_url: "/api/bot/v1/offline-charts/-50/cover",
			});
		}
		if (url.pathname === "/api/bot/v1/offline-charts/-66") {
			return Response.json({
				chart: {
					id: "-66",
					name: "Xéroa",
					difficulty: 18.8,
					badge: "AT Lv.18",
					cover_url: "/api/bot/v1/offline-charts/-66/cover",
					updated_at: "2026-11-01T16:35:58Z",
				},
				number: 66,
				filename: "Xéroa.zip",
				size: VALID_ZIP.byteLength,
				download_url: "/api/bot/v1/offline-charts/-66/download",
				cover_url: "/api/bot/v1/offline-charts/-66/cover",
			});
		}
		if (url.pathname === "/api/bot/v1/offline-charts/-66/download") {
			downloadCalls += 1;
			return new Response(new Uint8Array(VALID_ZIP), {
				status: 200,
				headers: { "Content-Type": "application/zip" },
			});
		}
		return new Response("not found", { status: 404 });
	};

	const listed = await listSuonasiOfflinePacks({
		store,
		fetchFn,
		env: TEST_ENV,
	});
	assert.equal(listed.version, "v1.10.1");
	assert.deepEqual(
		listed.charts.map((c) => c.id),
		["-66", "-50"],
	);
	assert.equal(listed.charts[0]?.rank, "AT");
	assert.equal(listed.charts[1]?.rank, "SP");

	const first = await resolveSuonasiOfflinePack("-66", {
		store,
		r2,
		fetchFn,
		env: TEST_ENV,
	});
	assert.equal(first.ok, true);
	if (!first.ok) return;
	assert.equal(downloadCalls, 1);
	assert.equal(headCalls, 1);
	assert.ok(first.r2Key && r2Objects.has(first.r2Key));
	assert.equal(first.url, `https://cdn.phibot.dev/${first.r2Key}?v=1`);
	assert.equal(r2Objects.get(first.r2Key)?.contentType, "application/zip");

	const second = await resolveSuonasiOfflinePack("-66", {
		store,
		r2,
		fetchFn,
		env: TEST_ENV,
	});
	assert.equal(second.ok, true);
	assert.equal(downloadCalls, 1);
	assert.equal(headCalls, 1);

	const freshStore = memStore();
	const third = await resolveSuonasiOfflinePack("-66", {
		store: freshStore,
		r2,
		fetchFn,
		env: TEST_ENV,
	});
	assert.equal(third.ok, true);
	assert.equal(downloadCalls, 1);
	assert.equal(headCalls, 2);

	const missing = await resolveSuonasiOfflinePack("-1", {
		store,
		r2,
		fetchFn,
		env: TEST_ENV,
	});
	assert.equal(missing.ok, false);
	if (!missing.ok) assert.equal(missing.status, 404);
});

const MINUTE = 60_000;
const iso = (agoMs: number) => new Date(Date.now() - agoMs).toISOString();

function packItem(id: string, updatedAt: string, name = `Saved ${id}`) {
	return {
		id,
		number: -Number(id),
		name,
		difficulty: 18,
		badge: "AT Lv.18",
		rank: "AT" as const,
		filename: `${name}.zip`,
		size: 1_000,
		hasCover: false,
		downloadPath: `/api/bot/v1/offline-charts/${id}/download`,
		coverPath: null,
		updatedAt,
	};
}

async function offlineStore(opts: {
	ids: string[];
	catalogAge: number;
	list?: { age: number; items: ReturnType<typeof packItem>[] };
}) {
	const store = memStore();
	await store.set(
		"phi:suonasiBotToken:v1",
		JSON.stringify({
			botId: TEST_ENV.SUONASI_BOT_ID,
			accessToken: "skbot_tok",
			expiresAtMs: Date.now() + 60 * MINUTE,
			renewalToken: "skbr_tok",
			renewalExpiresAtMs: Date.now() + 600 * MINUTE,
		}),
	);
	await store.set(
		"phi:suonasiCatalog:v1",
		JSON.stringify({
			revision: 116,
			version: "v1.10.1",
			total: opts.ids.length,
			charts: opts.ids.map((id) => ({
				id,
				name: `Chart ${id}`,
				difficulty: 18,
				badge: "AT Lv.18",
				coverUrl: `/api/bot/v1/offline-charts/${id}/cover`,
				onlineChartId: null,
				isOffline: true,
				updatedAt: "2026-12-01T00:00:00Z",
			})),
			fetchedAt: iso(opts.catalogAge),
		}),
	);
	if (opts.list) {
		await store.set(
			"phi:suonasiOfflineList:v1",
			JSON.stringify({
				version: "v1.10.1",
				revision: 116,
				charts: opts.list.items,
				fetchedAt: iso(opts.list.age),
			}),
		);
	}
	return store;
}

function offlineApi(failing: (id: string) => boolean) {
	const asked: string[] = [];
	const fetchFn: typeof fetch = async (input) => {
		const url = new URL(String(input));
		const id = /offline-charts\/(-\d+)$/.exec(url.pathname)?.[1];
		if (!id) return new Response("<!DOCTYPE html>", { status: 504 });
		asked.push(id);
		if (failing(id)) return new Response("/_guard/html.js", { status: 456 });
		return Response.json({
			chart: {
				id,
				name: `Fresh ${id}`,
				difficulty: 18,
				badge: "AT Lv.18",
				cover_url: `/api/bot/v1/offline-charts/${id}/cover`,
				updated_at: "2026-12-01T00:00:00Z",
			},
			number: 1,
			filename: `Fresh ${id}.zip`,
			size: 2_000,
			download_url: `/api/bot/v1/offline-charts/${id}/download`,
			cover_url: `/api/bot/v1/offline-charts/${id}/cover`,
		});
	};
	return { asked, fetchFn };
}

test("while Suonasi is down the saved offline list is served, dated, and mirrored packs still download", async () => {
	resetSuonasiCacheForTest();
	resetSuonasiOfflinePacksForTest();
	const item = packItem("-66", "2026-12-01T00:00:00Z");
	const store = await offlineStore({
		ids: ["-66"],
		catalogAge: 90 * MINUTE,
		list: { age: 90 * MINUTE, items: [item] },
	});
	const api = offlineApi(() => true);
	const opts = { store, fetchFn: api.fetchFn, env: TEST_ENV };

	const list = await listSuonasiOfflinePacks(opts);
	assert.equal(list.stale, true);
	assert.deepEqual(list.charts, [item]);
	assert.deepEqual(api.asked, []);

	const r2: OfflinePackR2Ops = {
		writable: true,
		publicUrl: (key) => `https://cdn.phibot.dev/${key}`,
		head: async () => true,
		put: async () => {},
	};
	const pack = await resolveSuonasiOfflinePack("-66", { ...opts, r2 });
	assert.equal(pack.ok, true);

	const none = await offlineStore({ ids: ["-66"], catalogAge: 90 * MINUTE });
	await assert.rejects(listSuonasiOfflinePacks({ ...opts, store: none }), {
		code: "unavailable",
	});
	assert.deepEqual(api.asked, []);
});

test("a chart Suonasi would not describe is filled in from the saved offline list", async () => {
	resetSuonasiCacheForTest();
	resetSuonasiOfflinePacksForTest();
	const listKey = "phi:suonasiOfflineList:v1";
	const names = (list: { charts: { name: string }[] }) =>
		list.charts.map((c) => c.name).sort();
	const current = "2026-12-01T00:00:00Z";

	const same = await offlineStore({
		ids: ["-50", "-66"],
		catalogAge: MINUTE,
		list: { age: 20 * MINUTE, items: [packItem("-66", current)] },
	});
	const api = offlineApi((id) => id === "-66");
	const opts = { fetchFn: api.fetchFn, env: TEST_ENV };
	const full = await listSuonasiOfflinePacks({ ...opts, store: same });
	assert.deepEqual(names(full), ["Fresh -50", "Saved -66"]);
	assert.equal(full.stale, undefined);
	assert.deepEqual(JSON.parse((await same.get(listKey)) ?? ""), full);

	const older = await offlineStore({
		ids: ["-50", "-66"],
		catalogAge: MINUTE,
		list: { age: 20 * MINUTE, items: [packItem("-66", "2026-11-01")] },
	});
	const before = await older.get(listKey);
	const mixed = await listSuonasiOfflinePacks({ ...opts, store: older });
	assert.deepEqual(names(mixed), ["Fresh -50", "Saved -66"]);
	assert.equal(await older.get(listKey), before);
});

test("when every chart fails the offline list gives up early instead of coming back empty", async () => {
	resetSuonasiCacheForTest();
	resetSuonasiOfflinePacksForTest();
	const ids = Array.from({ length: 40 }, (_, i) => String(-100 - i));
	const api = offlineApi(() => true);
	const opts = { fetchFn: api.fetchFn, env: TEST_ENV };

	const bare = await offlineStore({ ids, catalogAge: MINUTE });
	await assert.rejects(listSuonasiOfflinePacks({ ...opts, store: bare }), {
		code: "unavailable",
	});
	assert.ok(api.asked.length <= 11, `${api.asked.length} calls`);

	const items = ids.map((id) => packItem(id, "2026-12-01T00:00:00Z"));
	const kept = await offlineStore({
		ids,
		catalogAge: MINUTE,
		list: { age: 20 * MINUTE, items },
	});
	const list = await listSuonasiOfflinePacks({ ...opts, store: kept });
	assert.equal(list.charts.length, ids.length);
	assert.equal(list.stale, undefined);
});
