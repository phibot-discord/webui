import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import type { PhiraChart } from "@/lib/phira-account";
import {
	type PhiraR2Store,
	phiraChartR2Key,
	phiraImageR2Key,
	readPhiraChartCache,
	readPhiraR2,
	resetPhiraR2MemCacheForTest,
	waitPhiraR2Writes,
	writePhiraChartCache,
	writePhiraR2,
} from "./phira-r2-cache";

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

test("R2 keys are deterministic and scoped under phira-cache/", () => {
	assert.equal(phiraChartR2Key(48), "phira-cache/chart/48.json");
	const imgA = phiraImageR2Key("https://phira.5wyxi.com/files/abc.thumbnail");
	const imgB = phiraImageR2Key("https://phira.5wyxi.com/files/abc");
	assert.match(imgA, /^phira-cache\/img\/[0-9a-f]{32}$/);
	assert.notEqual(imgA, imgB);
});

test("readPhiraChartCache and writePhiraChartCache round-trip valid charts and ignore corrupt payloads", async () => {
	const { store, map } = memoryR2();
	const chart: PhiraChart = {
		id: 48,
		name: "Muspelheim",
		level: "AT Lv.16",
		difficulty: 16.3,
		charter: "Charter",
		composer: "Composer",
		illustrator: "Ill",
		description: null,
		ranked: true,
		reviewed: true,
		stable: true,
		stableRequest: false,
		illustration: "https://phira.5wyxi.com/files/ill-48",
		preview: "",
		file: "",
		uploader: 1,
		tags: [],
		rating: 4.62,
		ratingCount: 100,
		created: "2024-01-01T00:00:00Z",
		updated: "2024-01-01T00:00:00Z",
		chartUpdated: "2024-01-01T00:00:00Z",
	};

	assert.equal(await readPhiraChartCache(48, store), null);
	await writePhiraChartCache(chart, store);
	await waitPhiraR2Writes();

	assert.equal(
		map.get("phira-cache/chart/48.json")?.contentType,
		"application/json; charset=utf-8",
	);
	assert.deepEqual(await readPhiraChartCache(48, store), chart);

	map.set("phira-cache/chart/99.json", {
		body: Buffer.from(JSON.stringify({ id: 48, name: "Wrong ID" })),
		contentType: "application/json",
	});
	assert.equal(await readPhiraChartCache(99, store), null);

	map.set("phira-cache/chart/100.json", {
		body: Buffer.from("{bad json"),
		contentType: "application/json",
	});
	assert.equal(await readPhiraChartCache(100, store), null);
});

test("public 404 does not fall through to private R2 and caches misses until written", async () => {
	resetPhiraR2MemCacheForTest();
	const stored = new Map<string, Buffer>();
	const seen: string[] = [];
	const server = createServer((req, res) => {
		const chunks: Buffer[] = [];
		req.on("data", (c: Buffer) => chunks.push(c));
		req.on("end", () => {
			const url = new URL(req.url ?? "/", "http://127.0.0.1");
			seen.push(`${req.method} ${url.pathname}`);
			if (req.method === "PUT") {
				const key = decodeURIComponent(
					url.pathname.replace(/^\/phi-web-assets\//, ""),
				);
				stored.set(key, Buffer.concat(chunks));
				res.statusCode = 200;
				res.end();
				return;
			}
			const pubKey = decodeURIComponent(url.pathname.replace(/^\//, ""));
			const hit = stored.get(pubKey);
			if (hit) {
				res.statusCode = 200;
				res.end(hit);
				return;
			}
			res.statusCode = 404;
			res.end();
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as { port: number };
	const prev = { ...process.env };
	process.env.CLOUDFLARE_ACCOUNT_ID = "acc";
	process.env.CLOUDFLARE_R2_BUCKET = "phi-web-assets";
	process.env.CLOUDFLARE_R2_PUBLIC_BASE = `http://127.0.0.1:${port}`;
	process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "ak";
	process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "sk";
	process.env.CLOUDFLARE_R2_S3_ENDPOINT = `http://127.0.0.1:${port}`;
	const key = "phira-cache/chart/777777.json";
	try {
		assert.equal(await readPhiraR2(key), undefined);
		assert.deepEqual(seen, [`GET /${key}`]);
		assert.equal(await readPhiraR2(key), undefined);
		assert.deepEqual(seen, [`GET /${key}`]);
		const body = Buffer.from('{"id":777777,"name":"X"}');
		await writePhiraR2(key, body, "application/json; charset=utf-8");
		await waitPhiraR2Writes();
		assert.deepEqual(await readPhiraR2(key), body);
	} finally {
		process.env = prev;
		resetPhiraR2MemCacheForTest();
		server.closeAllConnections();
		server.close();
	}
});
