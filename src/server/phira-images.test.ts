import assert from "node:assert/strict";
import test from "node:test";
import {
	cachePhiraImage,
	detectImageExt,
	isAllowedPhiraImageUrl,
	phiraImageKey,
	prefetchPhiraImages,
	resetPhiraImageCacheForTest,
} from "./phira-images";
import {
	type PhiraR2Store,
	phiraImageR2Key,
	waitPhiraR2Writes,
} from "./phira-r2-cache";
import { isMemImageUrl, readMemImage } from "./render/mem-images";

const WEBP_HEADER = Buffer.from([
	0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const PNG_HEADER = Buffer.from([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const JPG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const GIF_HEADER = Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);

function memoryR2(): {
	store: PhiraR2Store;
	map: Map<string, { body: Buffer; contentType: string }>;
} {
	const map = new Map<string, { body: Buffer; contentType: string }>();
	return {
		map,
		store: {
			read: async (key) => map.get(key)?.body,
			write: async (key, body, contentType) => {
				map.set(key, { body, contentType });
			},
		},
	};
}

test("isAllowedPhiraImageUrl enforces HTTPS and host allowlist", () => {
	assert.equal(isAllowedPhiraImageUrl("https://files.phira.cn/abc"), true);
	assert.equal(isAllowedPhiraImageUrl("https://phira.5wyxi.com/files/a"), true);
	assert.equal(
		isAllowedPhiraImageUrl("https://phira-cdn.5wyxi.com/abc?sign=1"),
		true,
	);
	assert.equal(isAllowedPhiraImageUrl("https://phira.mivik.cn/x"), true);
	assert.equal(isAllowedPhiraImageUrl("http://files.phira.cn/abc"), false);
	assert.equal(isAllowedPhiraImageUrl("https://evil5wyxi.com/x"), false);
	assert.equal(isAllowedPhiraImageUrl("https://127.0.0.1/secret"), false);
	assert.equal(isAllowedPhiraImageUrl("https://evil.example/x.png"), false);
	assert.equal(
		isAllowedPhiraImageUrl("https://custom.phira.test/file/1", {
			PHIRA_API_URL: "https://custom.phira.test",
		}),
		true,
	);
});

test("detectImageExt sniffs magic bytes regardless of Content-Type", () => {
	assert.equal(detectImageExt(WEBP_HEADER), ".webp");
	assert.equal(detectImageExt(PNG_HEADER), ".png");
	assert.equal(detectImageExt(JPG_HEADER), ".jpg");
	assert.equal(detectImageExt(GIF_HEADER), ".gif");
	assert.equal(
		detectImageExt(Buffer.from("<html>not an image</html>")),
		undefined,
	);
});

test("cachePhiraImage caches permanently in R2, handles octet-stream WebP, thumbnail fallback, and redirect SSRF guard", async () => {
	resetPhiraImageCacheForTest();
	const { store, map } = memoryR2();
	const requested: string[] = [];
	const mockFetch = async (
		input: string | URL | Request,
	): Promise<Response> => {
		const url = typeof input === "string" ? input : input.toString();
		requested.push(url);
		if (url.endsWith(".thumbnail")) {
			return new Response("missing", { status: 404 });
		}
		if (url === "https://files.phira.cn/redirect-evil") {
			return new Response(null, {
				status: 302,
				headers: { Location: "https://169.254.169.254/latest/meta-data" },
			});
		}
		return new Response(WEBP_HEADER, {
			status: 200,
			headers: { "Content-Type": "application/octet-stream" },
		});
	};

	const expectedUri = `data:image/webp;base64,${WEBP_HEADER.toString("base64")}`;

	const uri1 = await cachePhiraImage("https://files.phira.cn/chart-1", {
		thumb: true,
		r2: store,
		fetchFn: mockFetch,
	});
	await waitPhiraR2Writes();
	assert.equal(uri1, expectedUri);
	assert.deepEqual(requested, [
		"https://files.phira.cn/chart-1.thumbnail",
		"https://files.phira.cn/chart-1",
	]);
	assert.equal(
		map.get(phiraImageR2Key("https://files.phira.cn/chart-1"))?.contentType,
		"image/webp",
	);
	assert.ok(
		map.has(phiraImageR2Key("https://files.phira.cn/chart-1.thumbnail")),
	);

	const countBefore = requested.length;
	const uriFull = await cachePhiraImage("https://files.phira.cn/chart-1", {
		thumb: false,
		r2: store,
		fetchFn: mockFetch,
	});
	const uriThumb = await cachePhiraImage("https://files.phira.cn/chart-1", {
		thumb: true,
		r2: store,
		fetchFn: mockFetch,
	});
	assert.equal(uriFull, expectedUri);
	assert.equal(uriThumb, expectedUri);
	assert.equal(requested.length, countBefore);

	const blocked = await cachePhiraImage(
		"https://files.phira.cn/redirect-evil",
		{ r2: store, fetchFn: mockFetch },
	);
	assert.equal(blocked, undefined);

	const countBeforeBatch = requested.length;
	const batch = await prefetchPhiraImages(
		[
			{ url: "https://files.phira.cn/chart-1", thumb: false },
			{ url: "https://evil.example/nope.png", thumb: false },
		],
		{ r2: store, fetchFn: mockFetch },
	);
	assert.equal(
		batch.map.get(phiraImageKey("https://files.phira.cn/chart-1", false)),
		expectedUri,
	);
	assert.equal(batch.failed, 1);
	assert.equal(requested.length, countBeforeBatch);

	const refBatch = await prefetchPhiraImages(
		[{ url: "https://files.phira.cn/chart-1", thumb: false }],
		{ r2: store, fetchFn: mockFetch, ref: true },
	);
	const memRef = refBatch.map.get(
		phiraImageKey("https://files.phira.cn/chart-1", false),
	);
	assert.ok(memRef && isMemImageUrl(memRef));
	assert.deepEqual(readMemImage(memRef), WEBP_HEADER);
});

test("prefetchPhiraImages distinguishes permanent 404/disallowed misses from transient 5xx failures", async () => {
	resetPhiraImageCacheForTest();
	const { store } = memoryR2();
	const mockFetch = async (
		input: string | URL | Request,
	): Promise<Response> => {
		const url = typeof input === "string" ? input : input.toString();
		if (url.includes("gone")) return new Response("not found", { status: 404 });
		if (url.includes("flaky")) return new Response("busy", { status: 503 });
		return new Response(WEBP_HEADER, { status: 200 });
	};

	const res = await prefetchPhiraImages(
		[
			{ url: "https://files.phira.cn/ok", thumb: false },
			{ url: "https://files.phira.cn/gone", thumb: true },
			{ url: "https://evil.example/disallowed.png", thumb: false },
			{ url: "https://files.phira.cn/flaky", thumb: false },
		],
		{ r2: store, fetchFn: mockFetch },
	);
	assert.equal(res.map.size, 1);
	assert.equal(res.failed, 3);
	assert.equal(res.transientFailed, 1);
});
