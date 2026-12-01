import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import {
	type CardSlot,
	cardR2Keys,
	readCachedPng,
	resetCardCacheForTest,
	writeCachedPng,
} from "./cache";

test("a kind's cards share a folder, and its current files share a version prefix", () => {
	const base = {
		userId: "123",
		kind: "b30",
		version: "rev1|0|v48",
		format: "jpeg" as const,
	};
	const zh = cardR2Keys({ ...base, variant: "zh" });
	const en = cardR2Keys({ ...base, variant: "en" });
	const newer = cardR2Keys({ ...base, version: "rev2|0|v48", variant: "zh" });
	assert.equal(zh.dir, "cards/123/b30/");
	assert.match(zh.key, /^cards\/123\/b30\/[0-9a-f]{16}-[0-9a-f]{32}\.jpg$/);
	assert.ok(en.key.startsWith(zh.current), "variants of a version coexist");
	assert.notEqual(en.key, zh.key);
	assert.equal(newer.dir, zh.dir);
	assert.ok(!zh.key.startsWith(newer.current), "an older version is stale");
	assert.equal(
		cardR2Keys({ ...base, userId: "a/b", variant: "" }).dir,
		"cards/a_b/b30/",
	);
	const webp = cardR2Keys({ ...base, variant: "zh", format: "webp" });
	assert.match(webp.key, /^cards\/123\/b30\/[0-9a-f]{16}-[0-9a-f]{32}\.webp$/);
	assert.ok(webp.key.startsWith(zh.current));
});

function slots(userId: string, version = "rev1|0|v59") {
	const base = { userId, kind: "b30", version };
	return {
		display: { ...base, variant: "en|webp80", format: "webp" } as CardSlot,
		bot: { ...base, variant: "en|jpeg", format: "jpeg" } as CardSlot,
	};
}

test("the display file reaches R2 as WebP, a restart reads it back, and the sweep keeps the bot's current file", async () => {
	resetCardCacheForTest();
	const objects = new Map<
		string,
		{ body: Buffer; type: string; disposition: string }
	>();
	const deleted: string[] = [];
	const server = createServer((req, res) => {
		const chunks: Buffer[] = [];
		req.on("data", (chunk: Buffer) => chunks.push(chunk));
		req.on("end", () => {
			const url = new URL(req.url ?? "", "http://r2.test");
			const key = decodeURIComponent(
				url.pathname.replace(/^\/phi-web-cache\/?/, ""),
			);
			if (req.method === "PUT") {
				objects.set(key, {
					body: Buffer.concat(chunks),
					type: String(req.headers["content-type"] ?? ""),
					disposition: String(req.headers["content-disposition"] ?? ""),
				});
				res.end();
				return;
			}
			if (req.method === "DELETE") {
				deleted.push(key);
				objects.delete(key);
				res.statusCode = 204;
				res.end();
				return;
			}
			if (req.method === "GET" && url.searchParams.get("list-type") === "2") {
				const prefix = url.searchParams.get("prefix") ?? "";
				const items = [...objects]
					.filter(([k]) => k.startsWith(prefix))
					.map(
						([k, o]) =>
							`<Contents><Key>${k}</Key><ETag>&quot;0123456789abcdef0123456789abcdef&quot;</ETag><Size>${o.body.length}</Size></Contents>`,
					)
					.join("");
				res.setHeader("content-type", "application/xml");
				res.end(
					`<ListBucketResult>${items}<IsTruncated>false</IsTruncated></ListBucketResult>`,
				);
				return;
			}
			const hit = req.method === "GET" ? objects.get(key) : undefined;
			if (hit) {
				res.end(hit.body);
				return;
			}
			res.statusCode = 404;
			res.end();
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as { port: number };
	const env = { ...process.env };
	process.env.CLOUDFLARE_R2_S3_ENDPOINT = `http://127.0.0.1:${port}`;
	process.env.CLOUDFLARE_R2_ACCESS_KEY_ID = "test-key-id";
	process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY = "test-secret";
	try {
		const at = slots("u-r2");
		const old = slots("u-r2", "rev0|0|v59");
		const bot = cardR2Keys(at.bot).key;
		const stale = cardR2Keys(old.bot).key;
		for (const k of [bot, stale]) {
			objects.set(k, {
				body: Buffer.from("bot"),
				type: "image/jpeg",
				disposition: "",
			});
		}
		const display = Buffer.from("webp-bytes");
		await writeCachedPng("phi:webCard:png:b30:u-r2:a", display, {
			slot: at.display,
		});
		const shown = cardR2Keys(at.display).key;
		for (let i = 0; i < 200 && !deleted.length; i++) {
			await new Promise((r) => setTimeout(r, 10));
		}
		assert.deepEqual(deleted, [stale]);
		assert.deepEqual(objects.get(shown), {
			body: display,
			type: "image/webp",
			disposition: 'attachment; filename="b30.webp"',
		});
		assert.deepEqual(
			[...objects.keys()].sort(),
			[bot, shown].sort(),
			"one file per card from the site",
		);
		assert.ok(objects.has(bot), "the bot's file of this version stays");
		resetCardCacheForTest();
		assert.deepEqual(
			await readCachedPng("phi:webCard:png:b30:u-r2:a", { slot: at.display }),
			{ bytes: display, store: "r2" },
		);
	} finally {
		process.env = env;
		resetCardCacheForTest();
		server.closeAllConnections();
		server.close();
	}
});
