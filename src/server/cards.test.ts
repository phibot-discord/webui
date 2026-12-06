import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import sharp from "sharp";
import { GET as privateCard } from "@/app/api/card/[kind]/route";
import { GET as publicCard } from "@/app/api/public/[slug]/card/[kind]/route";
import { setSessionForTest } from "@/auth";
import { setRequestLocaleForTest } from "@/i18n/server";
import { signCardEpoch } from "./bound";
import { cacheKey, readCachedPng, resetCardCacheForTest } from "./cache";
import { type CardKind, cardCacheKind } from "./card-kinds";
import { renderCard } from "./cards";
import { cardOgImage, cardOgResponse, titleCardImage } from "./og";
import { resetRateLimitForTest } from "./rate-limit";
import { createShare } from "./share";

const TOKEN = "abcdefghijklmnopqrstuvwxy";
const JPEG = Buffer.from("fake-jpeg");

function fakeHosts(
	opts: {
		notes?: object;
		render?: (id: string, data?: unknown, opts?: unknown) => Promise<unknown>;
	} = {},
) {
	const kv = new Map<string, string>();
	const reads: string[] = [];
	const tokenReads: string[] = [];
	const get = async (key: string) => {
		reads.push(key);
		return kv.get(key);
	};
	const store = {
		get,
		set: async (key: string, value: string) => {
			kv.set(key, value);
			return "OK";
		},
		del: async () => 1,
	};
	const save = {
		saveInfo: {
			gameFile: { url: "https://example.test/save.zip" },
			modifiedAt: { iso: "2026-01-01T00:00:00.000Z" },
			summary: {
				rankingScore: 15,
				challengeModeRank: 0,
				updatedAt: "2026-01-01T00:00:00.000Z",
			},
			PlayerId: "p",
		},
	};
	const data = {
		db: store,
		store,
		rt: {
			store: { isSessionTokenBanned: async () => false },
			fCompute: {
				convertRichText: (s: unknown) => String(s ?? ""),
				formatDate: (v: unknown) => String(v),
				rks: () => 0,
			},
			getInfo: {
				resources: "/nonexistent-phi-res",
				raw: () => undefined,
				getill: () => "",
			},
		},
		lib: {
			getBoundToken: async () => {
				tokenReads.push("memo");
				return TOKEN;
			},
			getToken: async () => {
				tokenReads.push("kv");
				return TOKEN;
			},
			loadSaveByToken: async () => save,
		},
	};
	if (opts.notes) kv.set("phi:notes:u1", JSON.stringify(opts.notes));
	let hostReads = 0;
	const web = Promise.resolve({
		...data,
		catalog: { randomIll: () => "" },
		render: opts.render ?? (async () => {}),
	});
	const g = globalThis as Record<string, unknown>;
	g.__phiDataHost = Promise.resolve(data);
	Object.defineProperty(globalThis, "__phiWebHost", {
		configurable: true,
		get: () => {
			hostReads += 1;
			return web;
		},
		set: () => undefined,
	});
	return {
		kv,
		reads,
		tokenReads,
		hostReads: () => hostReads,
		heightReads: () =>
			reads.filter((k) => k.startsWith("phi:cardHeight:")).length,
	};
}

const inMemory = (userId: string, kind: CardKind, etag: string) =>
	readCachedPng(
		cacheKey(cardCacheKind(kind), userId, etag.replace(/-p$/, "")),
		{ durable: false },
	);

type CardOut = Awaited<ReturnType<typeof renderCard>>;
type CardOk = Exclude<CardOut, { error: unknown }>;

function ok(v: CardOut): CardOk {
	assert.ok(!("error" in v), `unexpected ${JSON.stringify(v)}`);
	return v;
}

test("identical concurrent requests for a card held in memory are both hits, with no paint and no height read", async () => {
	const paint = paintsThen(0);
	const h = fakeHosts({ render: paint.render });
	ok(await renderCard("u-dedupe", "hisb30", { locale: "en" }));
	h.reads.length = 0;
	const [a, b] = await Promise.all([
		renderCard("u-dedupe", "hisb30", { locale: "en" }),
		renderCard("u-dedupe", "hisb30", { locale: "en" }),
	]);
	const x = ok(a);
	const y = ok(b);
	assert.equal(paint.calls(), 1, "only the first request painted");
	assert.equal(h.heightReads(), 0, "height is only needed for a render");
	assert.equal(x.etag, y.etag);
	assert.equal(x.stats.cache, "hit");
	assert.equal(x.stats.store, "mem");
	assert.equal(typeof x.stats.prepMs, "number");
	assert.ok(x.bytes.byteLength > 0);
});

test("If-None-Match on the current etag is answered as not modified, without the image", async () => {
	const paint = paintsThen(0);
	fakeHosts({ render: paint.render });
	const first = ok(await renderCard("u-304", "hisb30", { locale: "en" }));
	const before = paint.calls();
	const again = ok(
		await renderCard("u-304", "hisb30", {
			locale: "en",
			ifNoneMatch: `"${first.etag}"`,
		}),
	);
	assert.equal(again.notModified, true);
	assert.equal(again.bytes.byteLength, 0);
	assert.equal(again.etag, first.etag);
	assert.equal(again.stats.revalidated, true);
	assert.equal(typeof again.stats.prepMs, "number");
	assert.equal(paint.calls(), before, "no paint for a 304");
	const other = ok(
		await renderCard("u-304", "hisb30", {
			locale: "zh",
			ifNoneMatch: `"${first.etag}"`,
		}),
	);
	assert.notEqual(other.notModified, true, "another locale is another card");
	const download = ok(
		await renderCard("u-304", "hisb30", {
			locale: "en",
			ifNoneMatch: `"${first.etag}"`,
			download: true,
		}),
	);
	assert.notEqual(download.notModified, true, "downloads always get bytes");
});

test("a card already in memory does not boot the render host", async () => {
	const h = fakeHosts({ render: paintsThen(0).render });
	ok(await renderCard("u-mem", "hisb30", { locale: "en" }));
	await new Promise((r) => setImmediate(r));
	const booted = h.hostReads();
	const hit = ok(await renderCard("u-mem", "hisb30", { locale: "en" }));
	await new Promise((r) => setImmediate(r));
	assert.equal(hit.stats.cache, "hit");
	assert.equal(h.hostReads(), booted, "memory hit never asks for the host");
});

test("paint hooks fire for a fresh paint only, never for a card the cache answered", async () => {
	fakeHosts({ render: paintsThen(0).render });
	const painted: string[] = [];
	await renderCard("u-hooks", "hisb30", {
		locale: "en",
		onPaint: () => painted.push("paint"),
	});
	assert.deepEqual(painted, ["paint"]);
	ok(await renderCard("u-hooks-hit", "hisb30", { locale: "en" }));
	const hit = ok(
		await renderCard("u-hooks-hit", "hisb30", {
			locale: "en",
			onPaint: () => painted.push("hit"),
		}),
	);
	assert.equal(hit.stats.cache, "hit");
	assert.deepEqual(painted, ["paint"]);
});

test("a miss never looks for card height or card image in KV", async () => {
	const h = fakeHosts();
	const out = await renderCard("u-miss", "b30", { locale: "en" });
	assert.ok("error" in out && out.error === "render_failed");
	assert.equal(h.heightReads(), 0, h.reads.join(" "));
	assert.equal(
		h.reads.some((k) => k.startsWith("phi:webCard:")),
		false,
		h.reads.join(" "),
	);
});

test("the saved UI locale comes back for the cookie, while the request locale picks the card", async () => {
	fakeHosts({ notes: { locale: "zh" }, render: paintsThen(0).render });
	const out = ok(await renderCard("u1", "hisb30", { locale: "en" }));
	assert.equal(out.uiLocale, "zh");
	const fallback = ok(
		await renderCard("u1", "hisb30", { fallbackLocale: "en" }),
	);
	assert.notEqual(
		fallback.etag,
		out.etag,
		"no explicit locale: notes (zh) wins",
	);
});

test("a classic fallback after the chosen layout fails is served transient and never cached", async () => {
	const painted: string[] = [];
	const h = fakeHosts({
		render: async (id) => {
			painted.push(id);
			if (id !== "phi/update/update") throw new Error("broken layout");
			return {
				bytes: JPEG,
				mime: "image/jpeg",
				ext: "jpg",
				width: 800,
				height: 900,
			};
		},
	});
	const opts = { locale: "en" as const, style: "timeline" };
	const first = ok(await renderCard("u-fallback", "hisb30", opts));
	assert.deepEqual(painted, [
		"phi/update/update-timeline",
		"phi/update/update",
	]);
	assert.equal(first.transient, true, "served no-store by both card routes");
	assert.match(first.etag, /-p$/, "never matches the real card's ETag");
	assert.equal(first.stats.cache, "miss");
	await new Promise((r) => setTimeout(r, 5));
	assert.equal(
		[...h.kv.keys()].some((k) => k.startsWith("phi:cardHeight:")),
		false,
		"its height is not stored",
	);
	assert.equal(
		await inMemory("u-fallback", "hisb30", first.etag),
		undefined,
		"its image is not kept in memory",
	);
	const again = ok(await renderCard("u-fallback", "hisb30", opts));
	assert.equal(again.stats.cache, "miss", "not served from memory either");
	assert.equal(painted.length, 4, "the chosen layout is tried again");
});

test("a fallback paint is given its own height key and a fresh timeout", async () => {
	const seen: unknown[] = [];
	fakeHosts({
		render: async (_id, _data, opts) => {
			seen.push(opts);
			if (seen.length === 1) throw new Error("broken layout");
			return {
				bytes: JPEG,
				mime: "image/jpeg",
				ext: "jpg",
				width: 800,
				height: 900,
			};
		},
	});
	ok(
		await renderCard("u-fallback-opts", "hisb30", {
			locale: "en",
			style: "timeline",
		}),
	);
	assert.equal(seen.length, 2);
	const second = seen[1] as {
		heightKey?: unknown;
		height?: unknown;
		signal?: unknown;
	};
	assert.equal(typeof second.heightKey, "string");
	assert.match(String(second.heightKey), /:classic$/);
	assert.equal(second.height, undefined);
	assert.ok(second.signal instanceof AbortSignal);
	assert.equal(second.signal.aborted, false);
});

test("a card for an unbound user is refused at once, after one binding read", async () => {
	fakeHosts();
	const data = (await (globalThis as Record<string, unknown>)
		.__phiDataHost) as { lib: Record<string, unknown> };
	let reads = 0;
	const none = async () => {
		reads += 1;
		return undefined;
	};
	data.lib.getToken = none;
	data.lib.getBoundToken = none;
	const out = await renderCard("u-unbound", "b30", { locale: "en" });
	assert.ok("error" in out && out.error === "not_bound");
	assert.equal(reads, 1);
});

test("a reload request reads the binding from KV instead of the memo", async () => {
	const h = fakeHosts({ render: paintsThen(0).render });
	ok(await renderCard("u-fresh", "hisb30", { locale: "en" }));
	ok(await renderCard("u-fresh", "hisb30", { locale: "en", fresh: true }));
	assert.deepEqual(h.tokenReads, ["memo", "kv"]);
});

function paintStub(opts: { delayMs?: number; fail?: () => boolean } = {}) {
	let calls = 0;
	return {
		calls: () => calls,
		render: async () => {
			calls += 1;
			await new Promise((r) => setTimeout(r, opts.delayMs ?? 0));
			if (opts.fail?.()) throw new Error("raster crashed");
			return {
				bytes: JPEG,
				mime: "image/jpeg",
				ext: "jpg",
				width: 800,
				height: 900,
				timings: { paintMs: 5000, rasterMs: 4000 },
			};
		},
	};
}

test("two identical requests on a miss paint once and share the bytes and ETag", async () => {
	const paint = paintStub({ delayMs: 40 });
	fakeHosts({ render: paint.render });
	const opts = { locale: "en" as const };
	const [a, b] = await Promise.all([
		renderCard("u-paint-once", "hisb30", opts),
		renderCard("u-paint-once", "hisb30", opts),
	]);
	const x = ok(a);
	const y = ok(b);
	assert.equal(paint.calls(), 1, "one render for both");
	assert.equal(x.etag, y.etag);
	assert.deepEqual(x.bytes, y.bytes);
	assert.equal(x.stats.cache, "miss");
	assert.equal(y.stats.cache, "miss");
	const joined = [x, y].find((r) => r.stats.shared);
	const owner = [x, y].find((r) => !r.stats.shared);
	assert.ok(joined && owner, "one owner, one joiner");
	assert.equal(owner.stats.paintMs, 5000);
	assert.equal(joined.stats.dataMs, undefined);
	assert.equal(joined.stats.paintMs, undefined);
	assert.equal(joined.stats.rasterMs, undefined);
	assert.ok(joined.stats.cacheMs <= joined.stats.totalMs);
	assert.equal(typeof joined.stats.prepMs, "number");
});

test("a failed paint is shared by its joiners, then forgotten so the next request paints again", async () => {
	let failing = true;
	const paint = paintStub({ delayMs: 30, fail: () => failing });
	fakeHosts({ render: paint.render });
	const opts = { locale: "en" as const };
	const [a, b] = await Promise.all([
		renderCard("u-paint-fail", "hisb30", opts),
		renderCard("u-paint-fail", "hisb30", opts),
	]);
	assert.ok("error" in a && a.error === "render_failed");
	assert.ok("error" in b && b.error === "render_failed");
	assert.equal(paint.calls(), 1, "the joiner did not paint again");
	failing = false;
	const again = ok(await renderCard("u-paint-fail", "hisb30", opts));
	assert.equal(paint.calls(), 2, "the failure was not kept");
	assert.equal(again.stats.cache, "miss");
	assert.notEqual(again.stats.shared, true);
});

test("a card lookup that throws (R2 down) is treated as a miss and the card is painted", async () => {
	const paint = paintStub();
	fakeHosts({ render: paint.render });
	const r2Env = {
		CLOUDFLARE_ACCOUNT_ID: "acc",
		CLOUDFLARE_R2_ACCESS_KEY_ID: "test-key-id",
		CLOUDFLARE_R2_SECRET_ACCESS_KEY: "test-secret",
		CLOUDFLARE_R2_S3_ENDPOINT: "http://127.0.0.1:9/",
	};
	Object.assign(process.env, r2Env);
	try {
		const [a, b] = await Promise.all([
			renderCard("u-r2-down", "hisb30", { locale: "en" }),
			renderCard("u-r2-down", "hisb30", { locale: "en" }),
		]);
		assert.equal(ok(a).stats.cache, "miss");
		assert.equal(ok(b).etag, ok(a).etag);
		assert.equal(paint.calls(), 1, "both waited on one paint");
	} finally {
		for (const name of Object.keys(r2Env)) delete process.env[name];
	}
});

const MISSING = ["/tmp/phi-web-ill/original_ill/ill/a.png"];

function paintsThen(missingFirst: number, bytes: Buffer = JPEG) {
	let calls = 0;
	return {
		calls: () => calls,
		render: async () => {
			calls += 1;
			return {
				bytes,
				mime: "image/jpeg",
				ext: "jpg",
				width: 800,
				height: 900,
				...(calls <= missingFirst ? { missingImages: MISSING } : {}),
			};
		},
	};
}

const stored = (h: { kv: Map<string, string> }, prefix: string) =>
	[...h.kv.keys()].filter((k) => k.startsWith(prefix));

function shiftClock(ms: number) {
	const real = Date.now;
	Date.now = () => real() + ms;
	return () => {
		Date.now = real;
	};
}

const realJpeg = () =>
	sharp({
		create: { width: 16, height: 16, channels: 3, background: "#204060" },
	})
		.jpeg()
		.toBuffer();

test("a complete render is cached in memory without dead KV height writes, and the next request is a hit", async (t) => {
	const paint = paintsThen(0);
	const h = fakeHosts({ render: paint.render });
	const first = ok(await renderCard("u-complete", "hisb30", { locale: "en" }));
	assert.equal(first.stats.cache, "miss");
	assert.equal(first.transient, undefined);
	assert.doesNotMatch(first.etag, /-p$/);
	await new Promise((r) => setTimeout(r, 5));
	const card = cacheKey(cardCacheKind("hisb30"), "u-complete", first.etag);
	assert.deepEqual(
		(await inMemory("u-complete", "hisb30", first.etag))?.bytes,
		JPEG,
	);
	assert.deepEqual(stored(h, "phi:webCard:"), []);
	assert.equal(h.heightReads(), 0);
	assert.equal(stored(h, "phi:cardHeight:").length, 0);
	t.diagnostic(`healthy-card ${JSON.stringify({ etag: first.etag, card })}`);
	const again = ok(await renderCard("u-complete", "hisb30", { locale: "en" }));
	assert.equal(again.stats.cache, "hit");
	assert.equal(again.etag, first.etag);
	assert.equal(paint.calls(), 1);
});

test("the public card route answers a complete card with the shared cache header and its ETag", async (t) => {
	fakeHosts({ render: paintsThen(0).render });
	const slug = await createShare("u-route");
	const res = await publicCard(
		new Request(`https://example.test/api/public/${slug}/card/hisb30`, {
			headers: { "x-forwarded-for": "203.0.113.42" },
		}),
		{ params: Promise.resolve({ slug, kind: "hisb30" }) },
	);
	assert.equal(res.status, 200);
	const cacheControl = res.headers.get("cache-control");
	const etag = res.headers.get("etag");
	assert.equal(
		cacheControl,
		"public, s-maxage=300, stale-while-revalidate=86400",
	);
	assert.match(etag ?? "", /^"[0-9a-f]+"$/);
	t.diagnostic(`healthy-route ${JSON.stringify({ cacheControl, etag })}`);
});

test("a complete card's share preview is its crop, answered with the card preview cache header", async (t) => {
	fakeHosts({ render: paintsThen(0, await realJpeg()).render });
	const crop = await cardOgImage("u-og-complete", "hisb30", "en");
	assert.ok(Buffer.isBuffer(crop));
	const res = await cardOgResponse(Promise.resolve(crop), "/og/fallback.jpg");
	assert.equal(res.status, 200);
	const cacheControl = res.headers.get("cache-control");
	assert.equal(
		cacheControl,
		"public, max-age=300, s-maxage=21600, stale-while-revalidate=86400",
	);
	const sha256 = createHash("sha256").update(crop).digest("hex");
	t.diagnostic(
		`healthy-preview ${JSON.stringify({ sha256, cacheControl, type: res.headers.get("content-type"), length: res.headers.get("content-length") })}`,
	);
});

test("a layout fallback's share preview is still its crop", async () => {
	const jpeg = await realJpeg();
	const h = fakeHosts({
		render: async (id) => {
			if (id !== "phi/update/update") throw new Error("broken layout");
			return {
				bytes: jpeg,
				mime: "image/jpeg",
				ext: "jpg",
				width: 800,
				height: 900,
			};
		},
	});
	h.kv.set(
		"phi:notes:u-og-fallback",
		JSON.stringify({ cardStyle: { hisb30: "timeline" } }),
	);
	const card = ok(
		await renderCard("u-og-fallback", "hisb30", { locale: "en" }),
	);
	assert.equal(card.transient, true);
	assert.ok(
		Buffer.isBuffer(await cardOgImage("u-og-fallback", "hisb30", "en")),
	);
});

test("a render with a missing image is not cached, is reused from the hold for a minute, then painted again", async () => {
	const paint = paintsThen(1);
	const h = fakeHosts({ render: paint.render });
	const opts = { locale: "en" as const };
	const first = ok(await renderCard("u-missing-img", "hisb30", opts));
	assert.equal(first.transient, true);
	assert.match(first.etag, /-p$/);
	assert.ok(first.bytes.byteLength > 0);
	await new Promise((r) => setTimeout(r, 5));
	assert.equal(
		await inMemory("u-missing-img", "hisb30", first.etag),
		undefined,
	);
	assert.equal(stored(h, "phi:cardHeight:").length, 0);
	const held = ok(await renderCard("u-missing-img", "hisb30", opts));
	assert.equal(held.transient, true);
	assert.equal(held.etag, first.etag);
	assert.equal(held.stats.cache, "hit");
	assert.equal(paint.calls(), 1);
	const restore = shiftClock(61_000);
	try {
		const later = ok(await renderCard("u-missing-img", "hisb30", opts));
		assert.equal(later.stats.cache, "miss");
		assert.equal(later.transient, undefined);
		assert.equal(paint.calls(), 2);
		await new Promise((r) => setTimeout(r, 5));
		assert.ok(await inMemory("u-missing-img", "hisb30", later.etag));
		const hit = ok(await renderCard("u-missing-img", "hisb30", opts));
		assert.equal(hit.stats.cache, "hit");
		assert.equal(paint.calls(), 2);
	} finally {
		restore();
	}
});

test("a held answer keeps the paint's result, its missing-data list included", async () => {
	fakeHosts({ render: paintsThen(1).render });
	const opts = { locale: "en" as const };
	const first = ok(await renderCard("u-held-result", "hisb30", opts));
	assert.equal(first.transient, true);
	const held = ok(await renderCard("u-held-result", "hisb30", opts));
	const rest = (s: typeof first.stats) => {
		const { cache, store, prepMs, cacheMs, totalMs, ...other } = s;
		return other;
	};
	assert.equal(held.stats.cache, "hit");
	assert.ok("missing" in held.stats);
	assert.deepEqual(rest(held.stats), rest(first.stats));
	assert.deepEqual(
		{ ...held, stats: undefined },
		{ ...first, stats: undefined },
	);
});

test("the same player in another locale inside the minute gets a paint of its own", async () => {
	const paint = paintsThen(2);
	fakeHosts({ render: paint.render });
	const en = ok(await renderCard("u-held-locale", "hisb30", { locale: "en" }));
	assert.equal(en.transient, true);
	const ja = ok(await renderCard("u-held-locale", "hisb30", { locale: "ja" }));
	assert.equal(paint.calls(), 2);
	assert.notEqual(ja.etag, en.etag);
});

test("a no-cache request skips and drops the held card", async () => {
	let calls = 0;
	fakeHosts({
		render: async () => {
			calls += 1;
			if (calls === 2) throw new Error("raster crashed");
			return {
				bytes: JPEG,
				mime: "image/jpeg",
				ext: "jpg",
				width: 800,
				height: 900,
				...(calls === 1 ? { missingImages: MISSING } : {}),
			};
		},
	});
	const opts = { locale: "en" as const };
	const first = ok(await renderCard("u-held-fresh", "hisb30", opts));
	assert.equal(first.transient, true);
	const retry = await renderCard("u-held-fresh", "hisb30", {
		...opts,
		fresh: true,
	});
	assert.ok("error" in retry && retry.error === "render_failed");
	assert.equal(calls, 2);
	const next = ok(await renderCard("u-held-fresh", "hisb30", opts));
	assert.equal(calls, 3);
	assert.equal(next.transient, undefined);
});

test("a card image over 4 MB with a missing image is not held", async () => {
	const paint = paintsThen(2, Buffer.alloc(4 * 1024 * 1024 + 1));
	fakeHosts({ render: paint.render });
	const opts = { locale: "en" as const };
	const first = ok(await renderCard("u-held-big", "hisb30", opts));
	assert.equal(first.transient, true);
	ok(await renderCard("u-held-big", "hisb30", opts));
	assert.equal(paint.calls(), 2);
});

test("a paint with a progress listener keeps a card with a missing image out of the store too", async () => {
	const paint = paintsThen(1);
	fakeHosts({ render: paint.render });
	const painted: string[] = [];
	const opts = {
		locale: "en" as const,
		onPaint: () => painted.push("paint"),
	};
	const out = ok(await renderCard("u-missing-stream", "hisb30", opts));
	assert.deepEqual(painted, ["paint"]);
	assert.equal(out.transient, true);
	await new Promise((r) => setTimeout(r, 5));
	assert.equal(
		await inMemory("u-missing-stream", "hisb30", out.etag),
		undefined,
	);
	const held = ok(await renderCard("u-missing-stream", "hisb30", opts));
	assert.equal(held.transient, true);
	assert.deepEqual(painted, ["paint"]);
});

test("a share preview of a card with a missing image is the failed-render answer, also from the hold", async () => {
	const paint = paintsThen(1, await realJpeg());
	fakeHosts({ render: paint.render });
	const failed = { error: "render_failed", status: 503 };
	assert.deepEqual(await cardOgImage("u-og", "hisb30", "en"), failed);
	assert.deepEqual(await cardOgImage("u-og", "hisb30", "en"), failed);
	assert.equal(paint.calls(), 1);
	const restore = shiftClock(61_000);
	try {
		assert.ok(Buffer.isBuffer(await cardOgImage("u-og", "hisb30", "en")));
	} finally {
		restore();
	}
});

test("a title card painted with a missing image is not kept, and the next request paints it again", async () => {
	const paint = paintsThen(1, await realJpeg());
	fakeHosts({ render: paint.render });
	await assert.rejects(titleCardImage("tags", "ja"));
	const img = await titleCardImage("tags", "ja");
	assert.ok(Buffer.isBuffer(img));
	assert.equal(paint.calls(), 2);
});

test("a plain epoch is ignored and a signed one is a new card", async () => {
	const paint = paintStub();
	fakeHosts({ render: paint.render });
	const own = { locale: "en" as const };
	const first = ok(await renderCard("u-signed-epoch", "hisb30", own));
	assert.equal(paint.calls(), 1);
	await new Promise((r) => setTimeout(r, 5));
	const plain = ok(
		await renderCard("u-signed-epoch", "hisb30", {
			...own,
			epoch: "1764547200000",
		}),
	);
	assert.equal(paint.calls(), 1, "an unsigned epoch is ignored");
	assert.equal(plain.etag, first.etag);
	const before = process.env.AUTH_SECRET;
	process.env.AUTH_SECRET = "test-auth-secret";
	try {
		const other = ok(
			await renderCard("u-signed-epoch", "hisb30", {
				...own,
				epoch: signCardEpoch("u-other-epoch", "1764547200000"),
			}),
		);
		assert.equal(paint.calls(), 1, "another user's epoch is ignored");
		assert.equal(other.etag, first.etag);
		const signed = ok(
			await renderCard("u-signed-epoch", "hisb30", {
				...own,
				epoch: signCardEpoch("u-signed-epoch", "1764547200000"),
			}),
		);
		assert.equal(paint.calls(), 2);
		assert.notEqual(signed.etag, first.etag);
	} finally {
		if (before === undefined) delete process.env.AUTH_SECRET;
		else process.env.AUTH_SECRET = before;
	}
});

async function shareRoute(slug: string, kind: string, query = "") {
	resetRateLimitForTest();
	setRequestLocaleForTest("en");
	try {
		return await publicCard(
			new Request(
				`https://example.test/api/public/${slug}/card/${kind}${query}`,
				{ headers: { "x-forwarded-for": "203.0.113.9" } },
			),
			{ params: Promise.resolve({ slug, kind }) },
		);
	} finally {
		setRequestLocaleForTest();
	}
}

test("the share route sends junk queries to the clean URL before any lookup or limit; the site's own URLs are answered", async () => {
	const paint = paintStub();
	const h = fakeHosts({ render: paint.render });
	const slug = await createShare("u-share-clean");
	const path = `/api/public/${slug}/card/hisb30`;
	for (const query of [
		"",
		"?locale=en&style=classic",
		"?locale=zh&style=timeline",
		"?locale=ja&style=summary",
		"?style=classic&locale=en",
		"?download=1",
		"?locale=en&style=classic&download=1",
	]) {
		const res = await shareRoute(slug, "hisb30", query);
		assert.equal(res.status, 200, query);
		assert.equal(
			res.headers.get("cache-control"),
			"public, s-maxage=300, stale-while-revalidate=86400",
			query,
		);
		assert.equal(res.headers.get("location"), null, query);
	}
	const reads = h.reads.length;
	const paints = paint.calls();
	const cases: [string, string][] = [
		["?locale=en&style=classic&x=1", "?locale=en&style=classic"],
		[
			"?locale=en&style=classic&epoch=1764570000000.abc",
			"?locale=en&style=classic",
		],
		["?locale=en&locale=en&style=classic", "?locale=en&style=classic"],
		["?locale=ko&style=classic", "?style=classic"],
		["?locale=en&quality=fast", "?locale=en"],
		["?locale=en&quality=high&style=classic", "?locale=en&style=classic"],
		["?quality=fast&style=classic&download=1", "?style=classic&download=1"],
		["?locale=en&style=table", "?locale=en"],
		["?download=0", ""],
		["?download=1&download=1", "?download=1"],
		["?_=1", ""],
	];
	for (const [query, want] of cases) {
		const res = await shareRoute(slug, "hisb30", query);
		assert.equal(res.status, 308, query);
		assert.equal(res.headers.get("location"), `${path}${want}`, query);
		assert.equal(res.headers.get("cache-control"), "public, max-age=3600");
	}
	const unknown = await shareRoute("no-such-slug", "hisb30", "?x=1");
	assert.equal(unknown.status, 308);
	assert.equal(h.reads.length, reads, "no lookup for junk");
	assert.equal(paint.calls(), paints, "no render for junk");
	for (const [, want] of cases) {
		assert.equal((await shareRoute(slug, "hisb30", want)).status, 200, want);
	}
	resetRateLimitForTest();
	setRequestLocaleForTest("en");
	try {
		const from = (query: string) =>
			publicCard(
				new Request(`https://example.test${path}${query}`, {
					headers: { "x-forwarded-for": "203.0.113.19" },
				}),
				{ params: Promise.resolve({ slug, kind: "hisb30" }) },
			);
		for (let i = 0; i < 40; i++) {
			assert.equal((await from(`?n=${i}`)).status, 308);
		}
		assert.equal(
			(await from("?locale=en&style=classic")).status,
			200,
			"the redirects did not count against the limit",
		);
	} finally {
		setRequestLocaleForTest();
	}
});

const WEBP = Buffer.from("fake-webp");

function encodedPaints() {
	let calls = 0;
	const seen: unknown[] = [];
	return {
		calls: () => calls,
		seen,
		render: async (_id: string, _data?: unknown, opts?: unknown) => {
			calls += 1;
			seen.push(opts);
			return {
				bytes: WEBP,
				mime: "image/webp",
				ext: "webp",
				width: 800,
				height: 900,
			};
		},
	};
}

test("a paint asks for the WebP display only, and the display is what memory serves", async () => {
	const paint = encodedPaints();
	fakeHosts({ render: paint.render });
	const out = ok(await renderCard("u-enc", "hisb30", { locale: "en" }));
	const asked = paint.seen[0] as { encoding?: unknown; alternates?: unknown };
	assert.deepEqual(asked.encoding, { format: "webp", quality: 80, effort: 0 });
	assert.equal(asked.alternates, undefined);
	assert.equal(out.mime, "image/webp");
	assert.deepEqual(out.bytes, WEBP);
	const hit = ok(await renderCard("u-enc", "hisb30", { locale: "en" }));
	assert.equal(hit.stats.cache, "hit");
	assert.equal(hit.mime, "image/webp");
	assert.deepEqual(hit.bytes, WEBP);
	assert.equal(paint.calls(), 1);
});

test("the private card route answers WebP, download=1 the same image as an attachment, and an old quality parameter changes nothing", async () => {
	const paint = encodedPaints();
	fakeHosts({ render: paint.render });
	resetRateLimitForTest();
	setRequestLocaleForTest("en");
	setSessionForTest("u-private-route");
	try {
		const get = (query: string) =>
			privateCard(new Request(`https://example.test/api/card/hisb30${query}`), {
				params: Promise.resolve({ kind: "hisb30" }),
			});
		const view = await get("?locale=en");
		assert.equal(view.status, 200);
		assert.equal(view.headers.get("content-type"), "image/webp");
		assert.equal(view.headers.get("cache-control"), "private, no-cache");
		assert.equal(view.headers.get("content-disposition"), null);
		assert.deepEqual(Buffer.from(await view.arrayBuffer()), WEBP);
		const old = await get("?locale=en&quality=high");
		assert.equal(old.status, 200);
		assert.equal(old.headers.get("etag"), view.headers.get("etag"));
		const dl = await get("?locale=en&download=1");
		assert.equal(dl.status, 200);
		assert.equal(dl.headers.get("content-type"), "image/webp");
		assert.equal(
			dl.headers.get("content-disposition"),
			'attachment; filename="hisb30.webp"',
		);
		assert.equal(dl.headers.get("cache-control"), "private, no-cache");
		assert.equal(dl.headers.get("etag"), view.headers.get("etag"));
		assert.deepEqual(Buffer.from(await dl.arrayBuffer()), WEBP);
		assert.equal(paint.calls(), 1);
	} finally {
		setSessionForTest();
		setRequestLocaleForTest();
	}
});

test("the share route answers WebP, and download=1 the same image as an attachment under its cache header", async () => {
	const paint = encodedPaints();
	fakeHosts({ render: paint.render });
	const slug = await createShare("u-share-dl");
	const view = await shareRoute(slug, "hisb30", "?locale=en");
	assert.equal(view.status, 200);
	assert.equal(view.headers.get("content-type"), "image/webp");
	assert.deepEqual(Buffer.from(await view.arrayBuffer()), WEBP);
	const dl = await shareRoute(slug, "hisb30", "?locale=en&download=1");
	assert.equal(dl.status, 200);
	assert.equal(dl.headers.get("content-type"), "image/webp");
	assert.equal(
		dl.headers.get("content-disposition"),
		'attachment; filename="hisb30.webp"',
	);
	assert.equal(
		dl.headers.get("cache-control"),
		"public, s-maxage=300, stale-while-revalidate=86400",
	);
	assert.deepEqual(Buffer.from(await dl.arrayBuffer()), WEBP);
	assert.equal(paint.calls(), 1);
});

test("a share preview is cropped from the WebP display bytes", async () => {
	const webp = await sharp({
		create: { width: 16, height: 16, channels: 3, background: "#406020" },
	})
		.webp()
		.toBuffer();
	fakeHosts({ render: paintsThen(0, webp).render });
	const crop = await cardOgImage("u-og-webp", "hisb30", "en");
	assert.ok(Buffer.isBuffer(crop));
	assert.equal((await sharp(crop).metadata()).format, "jpeg");
});

test("direct card offload stores fresh misses on cards-worker and falls back to bytes on upload failure", async () => {
	const { createServer } = await import("node:http");
	const { CARD_DIRECT_HEADER, CARD_PROGRESS_HEADER, readCardProgress } =
		await import("@/lib/card-progress");
	const objects = new Map<string, Buffer>();
	const putContentTypes: (string | undefined)[] = [];
	let failPuts = false;
	let workerGets = 0;
	let workerLookups = 0;
	const server = createServer((req, res) => {
		const chunks: Buffer[] = [];
		req.on("data", (c: Buffer) => chunks.push(c));
		req.on("end", () => {
			const url = new URL(req.url ?? "/", "http://127.0.0.1");
			const token = url.pathname.slice(3);
			if (url.pathname.startsWith("/c/") && req.method === "PUT") {
				putContentTypes.push(req.headers["content-type"]);
				if (failPuts) {
					res.statusCode = 403;
					res.setHeader("content-type", "text/html");
					res.end("<!doctype html>blocked");
					return;
				}
				objects.set(token, Buffer.concat(chunks));
				res.setHeader("content-type", "application/json");
				res.end(JSON.stringify({ ok: true }));
				return;
			}
			if (url.pathname.startsWith("/l/") && req.method === "GET") {
				workerLookups += 1;
				res.setHeader("content-type", "application/json");
				res.end(
					JSON.stringify({
						card: objects.has(token) ? { uploaded: Date.now() } : null,
						partial: null,
					}),
				);
				return;
			}
			if (url.pathname.startsWith("/c/") && req.method === "GET") {
				workerGets += 1;
				const hit = objects.get(token);
				if (hit) {
					res.setHeader("content-type", "image/webp");
					res.end(hit);
					return;
				}
				res.statusCode = 404;
				res.end();
				return;
			}
			if (url.pathname.startsWith("/p/") && req.method === "DELETE") {
				res.setHeader("content-type", "application/json");
				res.end(JSON.stringify({ deleted: 0, truncated: false }));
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
	const paint = encodedPaints();
	fakeHosts({ render: paint.render });
	resetRateLimitForTest();
	setRequestLocaleForTest("en");
	setSessionForTest("u-direct-card");
	try {
		const freshRes = await privateCard(
			new Request("https://example.test/api/card/hisb30?locale=en", {
				headers: {
					[CARD_PROGRESS_HEADER]: "1",
					[CARD_DIRECT_HEADER]: "1",
				},
			}),
			{ params: Promise.resolve({ kind: "hisb30" }) },
		);
		assert.equal(freshRes.status, 200);
		const freshOut = await readCardProgress(
			freshRes.body as ReadableStream<Uint8Array>,
		);
		assert.ok("done" in freshOut);
		assert.ok(freshOut.done.url?.startsWith(`http://127.0.0.1:${port}/c/`));
		assert.ok(freshOut.done.etag);
		assert.equal(freshOut.image.length, 0);
		assert.equal(objects.size, 1);
		assert.equal(putContentTypes[0], "image/webp");

		const hitRes = await privateCard(
			new Request("https://example.test/api/card/hisb30?locale=en", {
				headers: {
					[CARD_PROGRESS_HEADER]: "1",
					[CARD_DIRECT_HEADER]: "1",
				},
			}),
			{ params: Promise.resolve({ kind: "hisb30" }) },
		);
		assert.equal(hitRes.status, 200);
		const hitOut = await readCardProgress(
			hitRes.body as ReadableStream<Uint8Array>,
		);
		assert.ok("done" in hitOut);
		assert.ok(hitOut.done.url?.startsWith(`http://127.0.0.1:${port}/c/`));
		assert.equal(hitOut.image.length, 0);
		assert.equal(workerGets, 0);

		resetCardCacheForTest();
		const coldRes = await privateCard(
			new Request("https://example.test/api/card/hisb30?locale=en", {
				headers: {
					[CARD_PROGRESS_HEADER]: "1",
					[CARD_DIRECT_HEADER]: "1",
				},
			}),
			{ params: Promise.resolve({ kind: "hisb30" }) },
		);
		const coldOut = await readCardProgress(
			coldRes.body as ReadableStream<Uint8Array>,
		);
		assert.ok("done" in coldOut);
		assert.ok(coldOut.done.url?.startsWith(`http://127.0.0.1:${port}/c/`));
		assert.equal(coldOut.image.length, 0);
		assert.equal(
			workerGets,
			0,
			"Vercel never downloads stored card bytes on direct hit",
		);
		assert.ok(workerLookups >= 2);
		assert.equal(paint.calls(), 1);

		const staleClient = await privateCard(
			new Request("https://example.test/api/card/hisb30?locale=en", {
				headers: { [CARD_PROGRESS_HEADER]: "1" },
			}),
			{ params: Promise.resolve({ kind: "hisb30" }) },
		);
		assert.equal(staleClient.status, 409);
		assert.equal((await staleClient.json()).code, "reload_needed");

		const slug = await createShare("u-direct-card");
		const pubRes = await shareRoute(slug, "hisb30", "?locale=en");
		assert.equal(pubRes.status, 302);
		assert.ok(
			pubRes.headers.get("location")?.startsWith(`http://127.0.0.1:${port}/c/`),
		);
		assert.equal(pubRes.headers.get("cache-control"), "public, s-maxage=300");
		const pubDl = await shareRoute(slug, "hisb30", "?locale=en&download=1");
		assert.equal(pubDl.status, 302);
		assert.match(
			pubDl.headers.get("location") ?? "",
			/response-content-disposition=attachment/,
		);

		resetCardCacheForTest();
		objects.clear();
		failPuts = true;
		const fallbackRes = await privateCard(
			new Request("https://example.test/api/card/hisb30?locale=en", {
				headers: {
					[CARD_PROGRESS_HEADER]: "1",
					[CARD_DIRECT_HEADER]: "1",
				},
			}),
			{ params: Promise.resolve({ kind: "hisb30" }) },
		);
		assert.equal(fallbackRes.status, 200);
		const fallbackOut = await readCardProgress(
			fallbackRes.body as ReadableStream<Uint8Array>,
		);
		assert.ok("done" in fallbackOut);
		assert.equal(fallbackOut.done.url, undefined);
		const fallbackBytes = Buffer.from(
			await new Blob(fallbackOut.image as BlobPart[]).arrayBuffer(),
		);
		assert.deepEqual(fallbackBytes, WEBP);

		resetCardCacheForTest();
		objects.clear();
		failPuts = false;
		fakeHosts({
			render: async () => ({
				bytes: WEBP,
				mime: "image/webp",
				ext: "webp",
				width: 1200,
				height: 900,
				missingImages: ["ill.png"],
			}),
		});
		const partialRes = await privateCard(
			new Request("https://example.test/api/card/hisb30?locale=en", {
				headers: {
					[CARD_PROGRESS_HEADER]: "1",
					[CARD_DIRECT_HEADER]: "1",
				},
			}),
			{ params: Promise.resolve({ kind: "hisb30" }) },
		);
		assert.equal(partialRes.status, 200);
		const partialOut = await readCardProgress(
			partialRes.body as ReadableStream<Uint8Array>,
		);
		assert.ok("done" in partialOut);
		assert.ok(partialOut.done.url?.startsWith(`http://127.0.0.1:${port}/c/`));
		assert.match(
			partialOut.done.url ?? "",
			/response-cache-control=private%2C%20no-store/,
		);
		assert.equal(partialOut.done.etag, undefined);
		assert.equal(partialOut.image.length, 0);
	} finally {
		process.env = env;
		setSessionForTest();
		setRequestLocaleForTest();
		resetCardCacheForTest();
		server.closeAllConnections();
		server.close();
	}
});
