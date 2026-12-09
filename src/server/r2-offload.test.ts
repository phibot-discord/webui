import assert from "node:assert/strict";
import { createServer } from "node:http";
import test, { afterEach } from "node:test";
import type { R2Config } from "./r2-base";
import {
	canOffloadCors,
	offloadKey,
	offloadToR2,
	resetR2OffloadForTest,
} from "./r2-offload";

afterEach(() => {
	resetR2OffloadForTest();
});

test("canOffloadCors allows configured site hosts and rejects unknown preview hosts", () => {
	assert.equal(
		canOffloadCors(new Request("https://phibot.dev/api/charts")),
		true,
	);
	assert.equal(
		canOffloadCors(new Request("https://pv.phibot.dev/api/charts")),
		true,
	);
	assert.equal(
		canOffloadCors(new Request("http://localhost:3000/api/charts")),
		true,
	);
	assert.equal(
		canOffloadCors(
			new Request("https://phi-webui-abc123.vercel.app/api/charts"),
		),
		false,
	);
});

test("offloadKey is deterministic, opaque, and scoped under its prefix", () => {
	const a = offloadKey("guess-cache/ear", "clip:d-2026-12-09:0:Song.0", ".ogg");
	const b = offloadKey("guess-cache/ear", "clip:d-2026-12-09:0:Song.0", ".ogg");
	const c = offloadKey("guess-cache/ear", "clip:d-2026-12-09:1:Song.0", ".ogg");
	assert.equal(a, b);
	assert.notEqual(a, c);
	assert.match(a, /^guess-cache\/ear\/[A-Za-z0-9_-]{24}\.ogg$/);
});

test("offloadToR2 uploads once, skips compute on warm hits and HEAD hits, and falls back inline on PUT error", async () => {
	const stored = new Map<string, Buffer>();
	let heads = 0;
	let puts = 0;
	let failPut = false;
	const server = createServer((req, res) => {
		const chunks: Buffer[] = [];
		req.on("data", (c: Buffer) => chunks.push(c));
		req.on("end", () => {
			const url = new URL(req.url ?? "/", "http://127.0.0.1");
			if (req.method === "HEAD") {
				heads += 1;
				const key = url.pathname.replace(/^\//, "");
				res.statusCode = stored.has(key) ? 200 : 404;
				res.end();
				return;
			}
			if (req.method === "PUT") {
				puts += 1;
				if (failPut) {
					res.statusCode = 500;
					res.end("boom");
					return;
				}
				const key = decodeURIComponent(
					url.pathname.replace(/^\/phi-web-assets\//, ""),
				);
				stored.set(key, Buffer.concat(chunks));
				res.statusCode = 200;
				res.end();
				return;
			}
			res.statusCode = 404;
			res.end();
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as { port: number };
	const cfg: R2Config = {
		accountId: "acc",
		apiToken: "",
		bucket: "phi-web-assets",
		publicBase: `http://127.0.0.1:${port}`,
		s3: {
			accessKeyId: "ak",
			secretAccessKey: "sk",
			endpoint: `http://127.0.0.1:${port}`,
		},
	};
	try {
		let loads = 0;
		const load = async () => {
			loads += 1;
			return {
				body: Buffer.from("ogg-bytes"),
				contentType: "audio/ogg",
			};
		};
		const first = await offloadToR2({
			key: "guess-cache/ear/abc.ogg",
			version: "1",
			probeHead: true,
			load,
			cfg,
		});
		assert.equal(first.kind, "redirect");
		assert.equal(
			first.url,
			`http://127.0.0.1:${port}/guess-cache/ear/abc.ogg?v=1`,
		);
		assert.equal(heads, 1);
		assert.equal(loads, 1);
		assert.equal(puts, 1);

		const warm = await offloadToR2({
			key: "guess-cache/ear/abc.ogg",
			version: "1",
			probeHead: true,
			load,
			cfg,
		});
		assert.equal(warm.kind, "redirect");
		assert.equal(heads, 1);
		assert.equal(loads, 1);
		assert.equal(puts, 1);

		resetR2OffloadForTest();
		const cold = await offloadToR2({
			key: "guess-cache/ear/abc.ogg",
			version: "1",
			probeHead: true,
			load,
			cfg,
		});
		assert.equal(cold.kind, "redirect");
		assert.equal(heads, 2);
		assert.equal(loads, 1);
		assert.equal(puts, 1);

		failPut = true;
		const fallback = await offloadToR2({
			key: "guess-cache/ear/fail.ogg",
			version: "1",
			probeHead: false,
			load,
			cfg,
		});
		assert.equal(fallback.kind, "inline");
		assert.equal(Buffer.from(fallback.body).toString("utf8"), "ogg-bytes");
	} finally {
		server.closeAllConnections();
		server.close();
	}
});
