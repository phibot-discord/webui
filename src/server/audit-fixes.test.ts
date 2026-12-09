import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { resetAuthOriginsForTest, withBoundAuthUrl } from "@/lib/auth-url";
import { clipName } from "@/lib/badge";
import { isProxyHost } from "@/phi/lib/const";
import { claimCacheRoot, pruneToBudget } from "@/phi/lib/disk-budget";
import { escapeHtml } from "@/phi/lib/html";
import type { Save } from "@/phi/lib/save";
import { SaveHistory } from "@/phi/lib/save-history";
import {
	cardR2Keys,
	dropUserCards,
	dropUserPhiraCards,
	resetCardCacheForTest,
} from "./cache";
import { assertSameOrigin } from "./http";
import { songIllPath } from "./ill";
import { createKv, type RemoteKv } from "./kv";
import { isPrivateIp } from "./outgoing";
import { r2ErrorSince, withR2ErrorScope } from "./r2";
import { rateLimit, rateLimitBy, resetRateLimitForTest } from "./rate-limit";
import { isAllowedLocalAssetPath, rewriteLocalUrls } from "./render/html";
import { SharedInflight } from "./render-lock";

test("isPrivateIp blocks private, loopback, CGNAT, link-local, ULA, and IPv4-mapped IPv6 addresses", () => {
	for (const ip of [
		"127.0.0.1",
		"10.0.0.1",
		"172.16.0.1",
		"172.31.255.254",
		"192.168.1.1",
		"169.254.169.254",
		"100.64.0.1",
		"100.127.255.254",
		"198.18.0.1",
		"224.0.0.1",
		"::1",
		"::",
		"fc00::1",
		"fd12:3456::1",
		"fe80::1",
		"::ffff:127.0.0.1",
		"::ffff:169.254.169.254",
		"::ffff:7f00:1",
		"64:ff9b::1",
	]) {
		assert.equal(isPrivateIp(ip), true, ip);
	}
	for (const ip of [
		"1.1.1.1",
		"8.8.8.8",
		"93.184.216.34",
		"2606:4700:4700::1111",
	]) {
		assert.equal(isPrivateIp(ip), false, ip);
	}
});

test("isProxyHost only matches explicitly trusted proxy origins", () => {
	assert.equal(isProxyHost("https://phi-sync.miyuki-yue.dev/kv/get"), true);
	assert.equal(isProxyHost("https://sync.phibot.dev/kv/get"), true);
	assert.equal(isProxyHost("https://worker.example.workers.dev/x"), true);
	assert.equal(isProxyHost("https://evil.example/steal"), false);
	assert.equal(isProxyHost("https://169.254.169.254/latest"), false);
	assert.equal(
		isProxyHost("https://rak3ffdi.cloud.tds1.tapapis.cn/1.1"),
		false,
	);
});

test("assertSameOrigin rejects cross-site, same-site, null, and mismatched origins on mutations", () => {
	const post = (headers: Record<string, string>) =>
		new Request("https://phibot.dev/api/unbind", {
			method: "POST",
			headers,
		});
	assert.equal(
		assertSameOrigin(post({ "sec-fetch-site": "cross-site" }))?.status,
		403,
	);
	assert.equal(
		assertSameOrigin(post({ "sec-fetch-site": "same-site" }))?.status,
		403,
	);
	assert.equal(
		assertSameOrigin(post({ origin: "https://evil.example" }))?.status,
		403,
	);
	assert.equal(assertSameOrigin(post({ origin: "null" }))?.status, 403);
	assert.equal(
		assertSameOrigin(
			post({
				"sec-fetch-site": "same-origin",
				origin: "https://phibot.dev",
			}),
		),
		undefined,
	);
	assert.equal(assertSameOrigin(post({})), undefined);
	assert.equal(
		assertSameOrigin(
			new Request("https://phibot.dev/api/recap", {
				method: "GET",
				headers: { "sec-fetch-site": "cross-site" },
			}),
		),
		undefined,
	);
});

test("escapeHtml escapes single quotes and clipName strips XML 1.0 control chars", () => {
	assert.equal(escapeHtml(`a'b"c<d>&`), "a&#39;b&quot;c&lt;d&gt;&amp;");
	assert.equal(clipName("AB\x00\x07\x0b\x0c\x1fCD\x7f"), "ABCD");
});

test("rewriteLocalUrls ignores text-node src= strings and blocks paths outside allowed roots", () => {
	assert.equal(isAllowedLocalAssetPath("/etc/passwd"), false);
	const html = `<div>src="/etc/passwd"</div><img src="/etc/passwd">`;
	const out = rewriteLocalUrls(html, process.cwd());
	assert.equal(out.images.length, 0);
	assert.equal(out.missingImages.length, 0);
	assert.equal(out.html, html);
});

test("songIllPath rejects path traversal segments", () => {
	assert.equal(songIllPath("/ill", "../../etc/passwd", "common"), "");
	assert.equal(songIllPath("/ill", "a/b", "low"), "");
	assert.equal(songIllPath("/ill", "..", "blur"), "");
	assert.equal(songIllPath("/ill", "valid", "common", "normal", "../x"), "");
});

test("SaveHistory blocks prototype pollution keys and deduplicates flat tail plateaus", () => {
	const h = new SaveHistory({
		rks: [{ date: "2026-01-01T00:00:00.000Z", value: 15 }],
		data: [{ date: "2026-01-01T00:00:00.000Z", value: [100, 0, 0, 0, 0] }],
		scoreHistory: JSON.parse(
			'{"__proto__":{"IN":[[100,1000000,"2026-01-01T00:00:00.000Z",true]]},"constructor":{"IN":[[100,1000000,"2026-01-01T00:00:00.000Z",true]]}}',
		),
	});
	assert.equal(Object.hasOwn(h.scoreHistory, "__proto__"), false);
	assert.equal(Object.hasOwn(h.scoreHistory, "constructor"), false);
	assert.equal(({} as Record<string, unknown>).IN, undefined);

	for (let day = 2; day <= 10; day++) {
		const iso = new Date(
			`2026-01-${String(day).padStart(2, "0")}T00:00:00.000Z`,
		);
		h.update({
			saveInfo: {
				PlayerId: "Test",
				modifiedAt: { iso },
				summary: {
					rankingScore: 15,
					challengeModeRank: 0,
					updatedAt: iso,
				},
			},
			gameProgress: { money: [100, 0, 0, 0, 0] },
			gameRecord: {},
		} as unknown as Save);
	}
	assert.equal(h.rks.length, 2);
	assert.equal(h.data.length, 2);
	assert.equal(
		new Date(h.rks[1]!.date).toISOString(),
		"2026-01-10T00:00:00.000Z",
	);
	assert.equal(
		new Date(h.data[1]!.date).toISOString(),
		"2026-01-10T00:00:00.000Z",
	);
});

test("pruneToBudget evicts recent files in emergency mode to break ENOSPC deadlocks", () => {
	const dir = mkdtempSync(join(tmpdir(), "phi-budget-emergency-"));
	const files = {
		setting: "PHI_TEST_BUDGET",
		folders: [""],
		nested: false,
		name: /\.bin$/,
		marker: ".phi-cache",
	};
	try {
		claimCacheRoot(dir, files, false);
		writeFileSync(join(dir, "a.bin"), Buffer.alloc(600));
		writeFileSync(join(dir, "b.bin"), Buffer.alloc(600));
		const now = Date.now();
		assert.equal(pruneToBudget(dir, 500, files, now, false), 1200);
		const remaining = pruneToBudget(dir, 500, files, now, true);
		assert.equal(remaining, 0);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("rateLimit isolates authenticated user buckets from anonymous key floods", () => {
	resetRateLimitForTest();
	const now = 10_000_000;
	for (let i = 0; i < 10; i++) {
		assert.equal(
			rateLimit({ userId: "victim", ip: `1.1.1.${i}` }, now).ok,
			true,
		);
	}
	assert.equal(rateLimit({ userId: "victim", ip: "1.1.1.99" }, now).ok, false);
	for (let i = 0; i < 10_500; i++) {
		rateLimitBy(`anon-flood:${i}`, 10, now);
	}
	assert.equal(
		rateLimit({ userId: "victim", ip: "1.1.2.1" }, now).ok,
		false,
		"anonymous flood must not evict authenticated user buckets",
	);
});

test("withBoundAuthUrl late finish after timeout never clobbers a newer concurrent owner", async () => {
	resetAuthOriginsForTest({
		AUTH_URLS: "https://phibot.dev,https://pv.phibot.dev",
	});
	const hung = Promise.withResolvers<void>();
	const holdB = Promise.withResolvers<void>();
	const bStarted = Promise.withResolvers<void>();
	const first = withBoundAuthUrl(
		new Headers({ host: "phibot.dev", "x-forwarded-proto": "https" }),
		() => hung.promise,
	);
	let seenByB: string | undefined;
	const second = withBoundAuthUrl(
		new Headers({ host: "pv.phibot.dev", "x-forwarded-proto": "https" }),
		async () => {
			bStarted.resolve();
			await holdB.promise;
			seenByB = process.env.AUTH_URL;
		},
		30,
	);
	await bStarted.promise;
	hung.resolve();
	await first;
	holdB.resolve();
	await second;
	assert.equal(seenByB, "https://pv.phibot.dev");
	assert.equal(process.env.AUTH_URL, undefined);
});

test("dropUserCards preserves Phira and Community cards; dropUserPhiraCards preserves Community cards", async () => {
	resetCardCacheForTest();
	const objects = new Map<string, Buffer>();
	const server = createServer((req, res) => {
		const url = new URL(req.url ?? "", "http://r2.test");
		const key = decodeURIComponent(
			url.pathname.replace(/^\/phi-web-cache\/?/, ""),
		);
		if (req.method === "DELETE") {
			objects.delete(key);
			res.statusCode = 204;
			res.end();
			return;
		}
		if (req.method === "GET" && url.searchParams.get("list-type") === "2") {
			const prefix = url.searchParams.get("prefix") ?? "";
			const items = [...objects.keys()]
				.filter((k) => k.startsWith(prefix))
				.map(
					(k) =>
						`<Contents><Key>${k}</Key><ETag>&quot;0123456789abcdef0123456789abcdef&quot;</ETag><Size>4</Size></Contents>`,
				)
				.join("");
			res.setHeader("content-type", "application/xml");
			res.end(
				`<ListBucketResult>${items}<IsTruncated>false</IsTruncated></ListBucketResult>`,
			);
			return;
		}
		res.statusCode = 404;
		res.end();
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as { port: number };
	const env = { ...process.env };
	delete process.env.CLOUDFLARE_R2_CARD_LINK_BASE;
	delete process.env.CLOUDFLARE_R2_CARD_KEY_ID;
	delete process.env.CLOUDFLARE_R2_CARD_KEY_SECRET;
	process.env.CLOUDFLARE_R2_S3_ENDPOINT = `http://127.0.0.1:${port}`;
	process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "k";
	process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "s";
	try {
		const phiKey = cardR2Keys({
			userId: "u42",
			kind: "b30",
			version: "v1",
			variant: "en",
			format: "webp",
		}).key;
		const phiraKey = cardR2Keys({
			userId: "u42",
			kind: "phira-b30",
			version: "v1",
			variant: "en",
			format: "webp",
		}).key;
		const commKey = cardR2Keys({
			userId: "u42",
			kind: "phira-community-b30",
			version: "v1",
			variant: "en",
			format: "webp",
		}).key;
		objects.set(phiKey, Buffer.from("phi"));
		objects.set(phiraKey, Buffer.from("phira"));
		objects.set(commKey, Buffer.from("comm"));

		await dropUserCards("u42");
		assert.equal(objects.has(phiKey), false);
		assert.equal(objects.has(phiraKey), true);
		assert.equal(objects.has(commKey), true);

		await dropUserPhiraCards("u42");
		assert.equal(objects.has(phiraKey), false);
		assert.equal(objects.has(commKey), true);
	} finally {
		process.env = env;
		resetCardCacheForTest();
		server.closeAllConnections();
		server.close();
	}
});

test("SharedInflight keeps running when only one of two callers aborts", async () => {
	const shared = new SharedInflight<string>();
	const acA = new AbortController();
	const acB = new AbortController();
	const gate = Promise.withResolvers<void>();
	let sawAborted = false;

	const runA = shared.run("k", acA.signal, async (sig) => {
		await gate.promise;
		sawAborted = sig.aborted;
		return "ok";
	});
	const runB = shared.run("k", acB.signal, async () => "never");
	acA.abort();
	gate.resolve();
	const [resA, resB] = await Promise.all([runA, runB]);
	assert.equal(sawAborted, false);
	assert.equal(resA.value, "ok");
	assert.equal(resB.value, "ok");
	assert.equal(resB.joined, true);
});

test("withR2ErrorScope isolates R2 error state per render", async () => {
	const t0 = performance.now();
	const isolated = await withR2ErrorScope(async () => r2ErrorSince(t0));
	assert.equal(isolated, false);
});

test("createKv keeps fresh kinds out of read overlay and never exposes failed writes", async () => {
	const data = new Map<string, string>();
	let failNextPut = false;
	let getCount = 0;
	const remote: RemoteKv = {
		label: "test",
		getRaw: async (k) => {
			getCount += 1;
			return data.get(k);
		},
		putRaw: async (k, v) => {
			if (failNextPut) throw new Error("put failed");
			data.set(k, v);
		},
		delRaw: async (k) => {
			data.delete(k);
		},
		listRaw: async () => [],
	};
	const { store } = createKv(remote);
	data.set("phi:phiraCommunitySnapshot:u1", JSON.stringify({ d: "v1" }));
	assert.equal(await store.get("phi:phiraCommunitySnapshot:u1"), "v1");
	assert.equal(await store.get("phi:phiraCommunitySnapshot:u1"), "v1");
	assert.equal(getCount, 2, "fresh kind must not stay in 60s read overlay");

	failNextPut = true;
	await assert.rejects(
		store.set("phi:phiraCommunitySnapshot:u1", "uncommitted"),
		/put failed/,
	);
	assert.equal(await store.get("phi:phiraCommunitySnapshot:u1"), "v1");
});
