import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import {
	BG_MAX_EDGE,
	fitPaintImages,
	LARGE_MAX_EDGE,
	maxEdgeFor,
	sniffImageSize,
	TILE_MAX_EDGE,
} from "./paint-images";

test("tile images larger than the paint budget are downscaled", async () => {
	const src = await sharp({
		create: {
			width: 1600,
			height: 900,
			channels: 3,
			background: { r: 255, g: 0, b: 0 },
		},
	})
		.png()
		.toBuffer();
	const [out] = await fitPaintImages([
		{ src: "file:///tmp/illLow/song.png", data: new Uint8Array(src) },
	]);
	assert.ok(out);
	const meta = await sharp(out.data).metadata();
	assert.ok((meta.width ?? 0) <= TILE_MAX_EDGE);
	assert.ok((meta.height ?? 0) <= TILE_MAX_EDGE);
});

test("blurred backgrounds keep a larger max edge", async () => {
	assert.equal(maxEdgeFor("/tmp/phi-web-ill-blur/abc.png"), BG_MAX_EDGE);
	assert.equal(maxEdgeFor("file:///illLow/song.png"), TILE_MAX_EDGE);
	const src = await sharp({
		create: {
			width: 1800,
			height: 1800,
			channels: 3,
			background: { r: 0, g: 0, b: 255 },
		},
	})
		.png()
		.toBuffer();
	const [out] = await fitPaintImages([
		{
			src: "file:///tmp/phi-web-ill-blur/abc.png",
			data: new Uint8Array(src),
		},
	]);
	assert.ok(out);
	const meta = await sharp(out.data).metadata();
	assert.equal(meta.width, 1800);
	assert.equal(meta.height, 1800);
});

test("full-size jackets may keep 1536 px", () => {
	assert.equal(maxEdgeFor("/tmp/x/original_ill/ill/A.png"), 1536);
	assert.equal(maxEdgeFor("/tmp/x/original_ill/illLow/A.png"), 640);
	assert.equal(maxEdgeFor("/tmp/x/original_ill/illBlur/A.png"), 2048);
	assert.equal(LARGE_MAX_EDGE, 1536);
});

test("sniffImageSize reads PNG and WebP (lossy, lossless, extended) headers without sharp", async () => {
	const png = await sharp({
		create: {
			width: 320,
			height: 180,
			channels: 3,
			background: { r: 10, g: 20, b: 30 },
		},
	})
		.png()
		.toBuffer();
	assert.deepEqual(sniffImageSize(new Uint8Array(png)), {
		width: 320,
		height: 180,
		format: "png",
		hasAlpha: false,
	});

	const jpeg = await sharp({
		create: {
			width: 450,
			height: 450,
			channels: 3,
			background: { r: 20, g: 40, b: 80 },
		},
	})
		.jpeg({ quality: 82 })
		.toBuffer();
	assert.deepEqual(sniffImageSize(new Uint8Array(jpeg)), {
		width: 450,
		height: 450,
		format: "jpeg",
		hasAlpha: false,
	});

	const webpLossy = await sharp({
		create: {
			width: 480,
			height: 270,
			channels: 3,
			background: { r: 40, g: 50, b: 60 },
		},
	})
		.webp({ quality: 80 })
		.toBuffer();
	assert.deepEqual(sniffImageSize(new Uint8Array(webpLossy)), {
		width: 480,
		height: 270,
		format: "webp",
	});

	const webpLossless = await sharp({
		create: {
			width: 123,
			height: 77,
			channels: 4,
			background: { r: 10, g: 20, b: 30, alpha: 0.5 },
		},
	})
		.webp({ lossless: true })
		.toBuffer();
	assert.deepEqual(sniffImageSize(new Uint8Array(webpLossless)), {
		width: 123,
		height: 77,
		format: "webp",
	});

	assert.equal(sniffImageSize(new Uint8Array([1, 2, 3])), undefined);

	const input = new Uint8Array(png);
	const [out] = await fitPaintImages([
		{ src: "file:///tmp/illLow/small.png", data: input },
	]);
	assert.equal(out?.data, input);

	const svg = new TextEncoder().encode(
		`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="184"><rect width="200" height="184" fill="#fff"/></svg>`,
	);
	const [svgOut] = await fitPaintImages([
		{ src: "data:image/svg+xml;base64,abc", data: svg },
	]);
	assert.equal(svgOut?.data, svg);
});
