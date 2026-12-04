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

	// 1. Listing includes only uploaded offline charts (-66, -50), sorted by difficulty desc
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

	// 2. First resolve misses KV + R2 -> downloads from Suonasi and stores permanently in R2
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

	// 3. Second resolve hits KV pointer -> zero R2 HEAD and zero Suonasi download calls
	const second = await resolveSuonasiOfflinePack("-66", {
		store,
		r2,
		fetchFn,
		env: TEST_ENV,
	});
	assert.equal(second.ok, true);
	assert.equal(downloadCalls, 1);
	assert.equal(headCalls, 1);

	// 4. Cold KV + warm R2 -> R2 HEAD succeeds, still zero extra Suonasi downloads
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

	// 5. Legacy offline chart without uploaded pack returns 404
	const missing = await resolveSuonasiOfflinePack("-1", {
		store,
		r2,
		fetchFn,
		env: TEST_ENV,
	});
	assert.equal(missing.ok, false);
	if (!missing.ok) assert.equal(missing.status, 404);
});
