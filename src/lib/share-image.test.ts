import assert from "node:assert/strict";
import test from "node:test";
import { prepareShareImage, shareFileName } from "./share-image";

type Call = [string, ...unknown[]];

function stubGlobals(stubs: Record<string, unknown>) {
	const saved = Object.keys(stubs).map(
		(key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
	);
	for (const [key, value] of Object.entries(stubs)) {
		Object.defineProperty(globalThis, key, {
			value,
			configurable: true,
			writable: true,
		});
	}
	return () => {
		for (const [key, descriptor] of saved) {
			if (descriptor) Object.defineProperty(globalThis, key, descriptor);
			else Reflect.deleteProperty(globalThis, key);
		}
	};
}

function webp(bytes = [1, 2, 3]) {
	return new Blob([new Uint8Array(bytes)], { type: "image/webp" });
}

async function withBlobUrl<T>(blob: Blob, body: (url: string) => Promise<T>) {
	const url = URL.createObjectURL(blob);
	try {
		return await body(url);
	} finally {
		URL.revokeObjectURL(url);
	}
}

async function bytes(file: Blob) {
	return [...new Uint8Array(await file.arrayBuffer())];
}

function fakeBitmap(width: number, height: number, calls: Call[]) {
	return {
		width,
		height,
		close() {
			calls.push(["bitmap.close"]);
		},
	};
}

function fakeContext(calls: Call[]) {
	return {
		set fillStyle(value: string) {
			calls.push(["fillStyle", value]);
		},
		fillRect(...args: number[]) {
			calls.push(["fillRect", ...args]);
		},
		drawImage(_bitmap: unknown, ...args: number[]) {
			calls.push(["drawImage", ...args]);
		},
	};
}

function offscreenCanvas(
	calls: Call[],
	out: () => Blob | Promise<Blob>,
	context: ReturnType<typeof fakeContext> | null = fakeContext(calls),
) {
	return class FakeOffscreenCanvas {
		constructor(width: number, height: number) {
			calls.push(["canvas", width, height]);
		}
		set width(value: number) {
			calls.push(["canvas.width", value]);
		}
		set height(value: number) {
			calls.push(["canvas.height", value]);
		}
		getContext() {
			return context;
		}
		async convertToBlob(options: unknown) {
			calls.push(["convertToBlob", options]);
			return out();
		}
	};
}

const jpegOut = () =>
	new Blob([new Uint8Array([9, 9])], { type: "image/jpeg" });

test("shareFileName swaps the extension to match the type", () => {
	assert.equal(
		shareFileName("p-b30-2026-12-01.jpg", "image/webp"),
		"p-b30-2026-12-01.webp",
	);
	assert.equal(shareFileName("p-b30.webp", "image/jpeg"), "p-b30.jpg");
	assert.equal(shareFileName("p-b30.JPEG", "image/jpeg"), "p-b30.jpg");
	assert.equal(shareFileName("p-b30", "image/png"), "p-b30.png");
	assert.equal(shareFileName("v1.2-card.jpg", "image/avif"), "v1.2-card.avif");
	assert.equal(shareFileName("v1.2", "image/jpeg"), "v1.2.jpg");
	assert.equal(
		shareFileName("p-b30.jpg", "application/octet-stream"),
		"p-b30.jpg",
	);
	assert.equal(shareFileName("p-b30.jpg", ""), "p-b30.jpg");
});

test("a picture that is already a JPEG is wrapped as it is", async () => {
	const restore = stubGlobals({
		createImageBitmap: () => {
			throw new Error("must not decode");
		},
	});
	try {
		const blob = new Blob([new Uint8Array([7, 8, 9])], { type: "image/jpeg" });
		const file = await withBlobUrl(blob, (url) =>
			prepareShareImage(url, "p-b30.jpg"),
		);
		assert.ok(file instanceof File);
		assert.equal(file.name, "p-b30.jpg");
		assert.equal(file.type, "image/jpeg");
		assert.deepEqual(await bytes(file), [7, 8, 9]);
	} finally {
		restore();
	}
});

test("a WebP is redrawn over black and encoded as a JPEG at 0.92", async () => {
	const calls: Call[] = [];
	const restore = stubGlobals({
		createImageBitmap: async () => fakeBitmap(40, 30, calls),
		OffscreenCanvas: offscreenCanvas(calls, jpegOut),
	});
	try {
		const file = await withBlobUrl(webp(), (url) =>
			prepareShareImage(url, "p-b30-2026-12-01.jpg"),
		);
		assert.equal(file.name, "p-b30-2026-12-01.jpg");
		assert.equal(file.type, "image/jpeg");
		assert.deepEqual(await bytes(file), [9, 9]);
		assert.deepEqual(
			calls.map((c) => c[0]),
			[
				"canvas",
				"fillStyle",
				"fillRect",
				"drawImage",
				"convertToBlob",
				"canvas.width",
				"canvas.height",
				"bitmap.close",
			],
		);
		assert.deepEqual(calls[0], ["canvas", 40, 30]);
		assert.deepEqual(calls[2], ["fillRect", 0, 0, 40, 30]);
		assert.deepEqual(calls[4], [
			"convertToBlob",
			{ type: "image/jpeg", quality: 0.92 },
		]);
		assert.deepEqual(calls[5], ["canvas.width", 0]);
		assert.deepEqual(calls[6], ["canvas.height", 0]);
	} finally {
		restore();
	}
});

test("a canvas element with toBlob is used when OffscreenCanvas is missing", async () => {
	const calls: Call[] = [];
	const canvas = {
		width: 0,
		height: 0,
		getContext: () => fakeContext(calls),
		toBlob(cb: (b: Blob | null) => void, type: string, quality: number) {
			calls.push(["toBlob", type, quality]);
			cb(jpegOut());
		},
	};
	const restore = stubGlobals({
		createImageBitmap: async () => fakeBitmap(20, 10, calls),
		OffscreenCanvas: undefined,
		document: { createElement: () => canvas },
	});
	try {
		const file = await withBlobUrl(webp(), (url) =>
			prepareShareImage(url, "x.jpg"),
		);
		assert.equal(file.type, "image/jpeg");
		assert.equal(file.name, "x.jpg");
		assert.deepEqual(await bytes(file), [9, 9]);
		assert.deepEqual(
			calls.find((c) => c[0] === "toBlob"),
			["toBlob", "image/jpeg", 0.92],
		);
		assert.equal(canvas.width, 0);
		assert.equal(canvas.height, 0);
		assert.deepEqual(calls.at(-1), ["bitmap.close"]);
	} finally {
		restore();
	}
});

test("a picture of exactly 16 777 216 pixels is still converted", async () => {
	const calls: Call[] = [];
	const restore = stubGlobals({
		createImageBitmap: async () => fakeBitmap(4096, 4096, calls),
		OffscreenCanvas: offscreenCanvas(calls, jpegOut),
	});
	try {
		const file = await withBlobUrl(webp(), (url) =>
			prepareShareImage(url, "x.jpg"),
		);
		assert.equal(file.type, "image/jpeg");
	} finally {
		restore();
	}
});

test("a larger picture falls back to the WebP and closes the bitmap", async () => {
	const calls: Call[] = [];
	const restore = stubGlobals({
		createImageBitmap: async () => fakeBitmap(4097, 4096, calls),
		OffscreenCanvas: offscreenCanvas(calls, jpegOut),
	});
	try {
		const file = await withBlobUrl(webp([5, 6]), (url) =>
			prepareShareImage(url, "x-2026.jpg"),
		);
		assert.equal(file.type, "image/webp");
		assert.equal(file.name, "x-2026.webp");
		assert.deepEqual(await bytes(file), [5, 6]);
		assert.deepEqual(calls, [["bitmap.close"]]);
	} finally {
		restore();
	}
});

test("a failed decode falls back to the WebP", async () => {
	const restore = stubGlobals({
		createImageBitmap: async () => {
			throw new Error("decode");
		},
	});
	try {
		const file = await withBlobUrl(webp([5, 6]), (url) =>
			prepareShareImage(url, "x.jpg"),
		);
		assert.equal(file.type, "image/webp");
		assert.equal(file.name, "x.webp");
		assert.deepEqual(await bytes(file), [5, 6]);
	} finally {
		restore();
	}
});

test("a browser without createImageBitmap falls back to the WebP", async () => {
	const restore = stubGlobals({ createImageBitmap: undefined });
	try {
		const file = await withBlobUrl(webp(), (url) =>
			prepareShareImage(url, "x.jpg"),
		);
		assert.equal(file.type, "image/webp");
		assert.equal(file.name, "x.webp");
	} finally {
		restore();
	}
});

test("a missing 2d context, a failed encode or a non-JPEG result fall back", async () => {
	const cases: Array<{
		out: () => Blob | Promise<Blob>;
		context?: null;
	}> = [
		{ out: jpegOut, context: null },
		{
			out: async () => {
				throw new Error("encode");
			},
		},
		{ out: () => new Blob([new Uint8Array([1])], { type: "image/png" }) },
		{ out: () => new Blob([], { type: "image/jpeg" }) },
	];
	for (const { out, context } of cases) {
		const calls: Call[] = [];
		const restore = stubGlobals({
			createImageBitmap: async () => fakeBitmap(8, 8, calls),
			OffscreenCanvas: offscreenCanvas(
				calls,
				out,
				context === null ? null : fakeContext(calls),
			),
		});
		try {
			const file = await withBlobUrl(webp([4]), (url) =>
				prepareShareImage(url, "x.jpg"),
			);
			assert.equal(file.type, "image/webp");
			assert.equal(file.name, "x.webp");
			assert.deepEqual(await bytes(file), [4]);
			assert.ok(calls.some((c) => c[0] === "canvas.width"));
			assert.ok(calls.some((c) => c[0] === "bitmap.close"));
		} finally {
			restore();
		}
	}
});

test("an unreadable blob URL rejects", async () => {
	const restore = stubGlobals({
		fetch: async () => {
			throw new TypeError("revoked");
		},
	});
	try {
		await assert.rejects(prepareShareImage("blob:gone", "x.jpg"), TypeError);
	} finally {
		restore();
	}
});
