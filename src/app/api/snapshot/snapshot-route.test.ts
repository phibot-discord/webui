import assert from "node:assert/strict";
import { createServer } from "node:http";
import test, { afterEach, beforeEach } from "node:test";
import { setSessionForTest } from "@/auth";
import { setRequestLocaleForTest } from "@/i18n/server";
import { resetCardCacheForTest } from "@/server/cache";
import { rateLimit, resetRateLimitForTest } from "@/server/rate-limit";
import { GET } from "./route";

beforeEach(() => {
	resetRateLimitForTest();
	setRequestLocaleForTest("en");
	setSessionForTest("u1");
});

afterEach(() => {
	setSessionForTest();
	setRequestLocaleForTest();
});

const get = (query: string) =>
	GET(new Request(`http://localhost/api/snapshot?${query}`));

test("the old wrapped view is refused as an unknown view", async () => {
	const res = await get("view=wrapped&lang=en");
	assert.equal(res.status, 404);
	assert.equal((await res.json()).code, "unknown_card");
});

test("the review view passes the view check", async () => {
	for (let i = 0; i < 10; i++) rateLimit({ userId: "u1", ip: "unknown" });
	const res = await get("view=review&lang=en");
	assert.equal(res.status, 429);
	assert.equal((await res.json()).code, "rate_limit");
});

test("the type, table and achievements views pass the view check", async () => {
	for (let i = 0; i < 10; i++) rateLimit({ userId: "u1", ip: "unknown" });
	for (const view of ["type", "suits", "achievements"]) {
		const res = await get(`view=${view}&lang=en`);
		assert.equal(res.status, 429, view);
		assert.equal((await res.json()).code, "rate_limit");
	}
	const levelled = await get("view=suits&level=15&lang=en");
	assert.equal(levelled.status, 429);
});

test("a table level that is not a level number is refused as an unknown card", async () => {
	for (const level of ["abc", "1.5", "100"]) {
		const res = await get(`view=suits&level=${level}&lang=en`);
		assert.equal(res.status, 404, level);
		assert.equal((await res.json()).code, "unknown_card");
	}
	for (let i = 0; i < 10; i++) rateLimit({ userId: "u1", ip: "unknown" });
	const ignored = await get("view=progress&level=abc&lang=en");
	assert.equal(ignored.status, 429);
});

test("an unknown view is still refused", async () => {
	const res = await get("view=table&lang=en");
	assert.equal(res.status, 404);
	assert.equal((await res.json()).code, "unknown_card");
});

test("snapshots render WebP, offload to cards-worker via 302, and fall back to bytes if upload fails", async () => {
	const WEBP = Buffer.from("RIFF\x00\x00\x00\x00WEBPVP8 ");
	const objects = new Map<string, Buffer>();
	let failPuts = false;
	let renders = 0;
	let lastEncoding: unknown;
	const server = createServer((req, res) => {
		const chunks: Buffer[] = [];
		req.on("data", (c: Buffer) => chunks.push(c));
		req.on("end", () => {
			const url = new URL(req.url ?? "/", "http://127.0.0.1");
			const token = url.pathname.slice(3);
			if (url.pathname.startsWith("/c/") && req.method === "PUT") {
				if (failPuts) {
					res.statusCode = 403;
					res.end("blocked");
					return;
				}
				objects.set(token, Buffer.concat(chunks));
				res.setHeader("content-type", "application/json");
				res.end(JSON.stringify({ ok: true }));
				return;
			}
			if (url.pathname.startsWith("/l/") && req.method === "GET") {
				res.setHeader("content-type", "application/json");
				res.end(
					JSON.stringify({
						card: objects.has(token) ? { uploaded: Date.now() } : null,
						partial: null,
					}),
				);
				return;
			}
			res.statusCode = 404;
			res.end();
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as { port: number };
	const env = { ...process.env };
	process.env.CLOUDFLARE_R2_CARD_LINK_BASE = `http://127.0.0.1:${port}`;
	process.env.CLOUDFLARE_R2_CARD_KEY_ID = "testkeyid";
	process.env.CLOUDFLARE_R2_CARD_KEY_SECRET = "testsecret";
	const g = globalThis as Record<string, unknown>;
	const prevWeb = Object.getOwnPropertyDescriptor(g, "__phiWebHost");
	const prevData = Object.getOwnPropertyDescriptor(g, "__phiDataHost");
	const save = {
		saveInfo: {
			PlayerId: "Tester",
			modifiedAt: { iso: "2026-12-06T00:00:00.000Z" },
			summary: { rankingScore: 15.5, challengeModeRank: 45 },
		},
		gameProgress: {},
		gameRecord: {},
		gameuser: { selfIntro: "" },
		getScore: () => undefined,
	};
	const kv = {
		get: async () => undefined,
		set: async () => undefined,
		del: async () => undefined,
		list: async () => [],
	};
	const host = Promise.resolve({
		db: kv,
		store: kv,
		rt: { db: kv, store: { isSessionTokenBanned: async () => false } },
		lib: {
			getBoundToken: async () => "tok-snap",
			getToken: async () => "tok-snap",
			loadSaveByToken: async () => save,
		},
		render: async (
			_id: string,
			_data: unknown,
			opts?: { encoding?: unknown },
		) => {
			renders += 1;
			lastEncoding = opts?.encoding;
			return {
				bytes: WEBP,
				mime: "image/webp",
				ext: "webp",
				width: 1200,
				height: 800,
			};
		},
	});
	g.__phiDataHost = host;
	g.__phiWebHost = host;
	resetCardCacheForTest();
	setSessionForTest("u-snap-offload");
	try {
		const first = await get("view=progress&lang=en");
		assert.equal(first.status, 302);
		assert.ok(
			first.headers.get("location")?.startsWith(`http://127.0.0.1:${port}/c/`),
		);
		assert.equal(renders, 1);
		assert.deepEqual(lastEncoding, { format: "webp", quality: 92, effort: 1 });
		assert.equal(objects.size, 1);

		const second = await get("view=progress&lang=en&download=1");
		assert.equal(second.status, 302);
		assert.match(
			second.headers.get("location") ?? "",
			/response-content-disposition=attachment/,
		);
		assert.equal(renders, 1);

		resetCardCacheForTest();
		objects.clear();
		failPuts = true;
		const fallback = await get("view=progress&lang=en");
		assert.equal(fallback.status, 200);
		assert.equal(fallback.headers.get("content-type"), "image/webp");
		assert.deepEqual(Buffer.from(await fallback.arrayBuffer()), WEBP);
	} finally {
		process.env = env;
		resetCardCacheForTest();
		if (prevWeb) Object.defineProperty(g, "__phiWebHost", prevWeb);
		else delete g.__phiWebHost;
		if (prevData) Object.defineProperty(g, "__phiDataHost", prevData);
		else delete g.__phiDataHost;
		server.closeAllConnections();
		server.close();
	}
});
