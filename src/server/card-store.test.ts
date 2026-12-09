import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import {
	cardLink,
	cardWorkerOpUrl,
	lookupCardObject,
	purgeCardPrefix,
	readCardObject,
	sealCardKey,
	storeCardObject,
} from "./card-store";
import type { CardLinkConfig } from "./r2-base";

const WORKER_CFG: CardLinkConfig = {
	base: "https://cards.phibot.dev",
	keyId: "testkeyid",
	keySecret: "testsecret",
};
const FIXTURE_KEY =
	"cards/u1/b30/0123456789abcdef-0123456789abcdef0123456789abcdef.jpg";
const FIXTURE_PREFIX = "cards/u1/b30/";
const FIXTURE_KEEP = "cards/u1/b30/0123456789abcdef-";
const FIXTURE_CACHE = "private, max-age=3600";
const FIXTURE_STORE_CACHE = "max-age=1800, phi-tries=3";
const SIGNED_AT = new Date(Date.UTC(2026, 11, 1, 6, 0, 0));

const EXPECTED_READ =
	"https://cards.phibot.dev/c/gKXMCZEflaEtxShx3pKw30o2l5m_RhGRYub9jIh5Ld5ruazNv2XVNsK1YzoWN67PdjzRUGwPmZfpLGeX-4sk-Ed_eln12msjaOm8Z0RUw1DNUTPmPCTqDu_NG-zd1w?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=testkeyid%2F20261201%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261201T060000Z&X-Amz-Expires=7200&X-Amz-SignedHeaders=host&response-cache-control=private%2C%20max-age%3D3600&X-Amz-Signature=635892512ac3dd3b932b162f5ef01a67649e02ea38accd29b32cf25cfd41c2d6";
const EXPECTED_PUT =
	"https://cards.phibot.dev/c/gKXMCZEflaEtxShx3pKw30o2l5m_RhGRYub9jIh5Ld5ruazNv2XVNsK1YzoWN67PdjzRUGwPmZfpLGeX-4sk-Ed_eln12msjaOm8Z0RUw1DNUTPmPCTqDu_NG-zd1w?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=testkeyid%2F20261201%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261201T060000Z&X-Amz-Expires=120&X-Amz-SignedHeaders=host&x-cache-control=max-age%3D1800%2C%20phi-tries%3D3&X-Amz-Signature=d860855dd7ad5f41c44b9711d9f32eb411293b154485ecd69469068ed745134f";
const EXPECTED_DELETE =
	"https://cards.phibot.dev/c/gKXMCZEflaEtxShx3pKw30o2l5m_RhGRYub9jIh5Ld5ruazNv2XVNsK1YzoWN67PdjzRUGwPmZfpLGeX-4sk-Ed_eln12msjaOm8Z0RUw1DNUTPmPCTqDu_NG-zd1w?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=testkeyid%2F20261201%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261201T060000Z&X-Amz-Expires=120&X-Amz-SignedHeaders=host&X-Amz-Signature=b2392c236e390c27c56b7eaa7cb9f59d2ee46448e4531a274355b9067ac29b49";
const EXPECTED_LOOKUP =
	"https://cards.phibot.dev/l/gKXMCZEflaEtxShx3pKw30o2l5m_RhGRYub9jIh5Ld5ruazNv2XVNsK1YzoWN67PdjzRUGwPmZfpLGeX-4sk-Ed_eln12msjaOm8Z0RUw1DNUTPmPCTqDu_NG-zd1w?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=testkeyid%2F20261201%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261201T060000Z&X-Amz-Expires=120&X-Amz-SignedHeaders=host&X-Amz-Signature=df388e40ec4e58e4c2bee91ee89df1fc181533fdc3dfc566cbb930776c4203a8";
const EXPECTED_PURGE =
	"https://cards.phibot.dev/p/jM5YGMAFJpZSxp9LV_M72y2-SeYkG0HTalcVZpBLhGHQx6izTVgSdLU?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=testkeyid%2F20261201%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261201T060000Z&X-Amz-Expires=120&X-Amz-SignedHeaders=host&keep=q4AQ1ZhWo8Jmq4MLF31OM_EVO8dRYXkdpS_9QGEcOD7BxX2HsH-npzh80t2bPKUIboETBjhvhjMRKQ&X-Amz-Signature=5b3fb633cba166eafc056b60caf09ae3c766625dfb0d464e5f1b43ecd9be3dd1";

test("cardLink and worker op URLs match the cards-worker fixtures byte-for-byte", () => {
	const midHour = new Date(Date.UTC(2026, 11, 1, 6, 42, 19));
	assert.equal(
		cardLink(
			FIXTURE_KEY,
			{ cacheControl: FIXTURE_CACHE, expiresSec: 7200, now: midHour },
			WORKER_CFG,
		),
		EXPECTED_READ,
		"read links round to the UTC hour so repeats share a URL",
	);
	const defaultLink = cardLink(
		FIXTURE_KEY,
		{ cacheControl: FIXTURE_CACHE, now: midHour },
		WORKER_CFG,
	);
	assert.ok(defaultLink);
	assert.equal(new URL(defaultLink).searchParams.get("X-Amz-Expires"), "21600");
	assert.equal(
		cardWorkerOpUrl(
			"c",
			"PUT",
			FIXTURE_KEY,
			{ query: { "x-cache-control": FIXTURE_STORE_CACHE }, now: SIGNED_AT },
			WORKER_CFG,
		),
		EXPECTED_PUT,
	);
	assert.equal(
		cardWorkerOpUrl("c", "DELETE", FIXTURE_KEY, { now: SIGNED_AT }, WORKER_CFG),
		EXPECTED_DELETE,
	);
	assert.equal(
		cardWorkerOpUrl("l", "GET", FIXTURE_KEY, { now: SIGNED_AT }, WORKER_CFG),
		EXPECTED_LOOKUP,
	);
	assert.equal(
		cardWorkerOpUrl(
			"p",
			"DELETE",
			FIXTURE_PREFIX,
			{ keep: FIXTURE_KEEP, now: SIGNED_AT },
			WORKER_CFG,
		),
		EXPECTED_PURGE,
	);
	assert.notEqual(
		sealCardKey(FIXTURE_KEY.replace(/\.jpg$/, ".webp"), WORKER_CFG.keySecret),
		sealCardKey(FIXTURE_KEY, WORKER_CFG.keySecret),
	);
});

test("cardLink adds a sanitized download disposition when filename is provided", () => {
	const link = cardLink(
		FIXTURE_KEY.replace(/\.jpg$/, ".webp"),
		{ cacheControl: FIXTURE_CACHE, filename: "b30.webp", now: SIGNED_AT },
		WORKER_CFG,
	);
	assert.ok(link);
	const parsed = new URL(link);
	assert.equal(
		parsed.searchParams.get("response-content-disposition"),
		'attachment; filename="b30.webp"',
	);
});

test("opsBase isolates Worker ops while public cardLink stays on base", () => {
	const splitCfg: CardLinkConfig = {
		...WORKER_CFG,
		opsBase: "https://phi-cards-ops.miyuki-yue.dev",
	};
	const pub = cardLink(FIXTURE_KEY, { now: SIGNED_AT }, splitCfg);
	const op = cardWorkerOpUrl(
		"l",
		"GET",
		FIXTURE_KEY,
		{ now: SIGNED_AT },
		splitCfg,
	);
	assert.ok(pub && op);
	assert.equal(new URL(pub).origin, "https://cards.phibot.dev");
	assert.equal(new URL(op).origin, "https://phi-cards-ops.miyuki-yue.dev");
});

test("lookupCardObject, storeCardObject, readCardObject, and purgeCardPrefix talk to the Worker", async () => {
	const seen: {
		method: string;
		path: string;
		query: URLSearchParams;
		contentType?: string;
		body: Buffer;
	}[] = [];
	const stored = new Map<string, Buffer>();
	const server = createServer((req, res) => {
		const chunks: Buffer[] = [];
		req.on("data", (c: Buffer) => chunks.push(c));
		req.on("end", () => {
			const url = new URL(req.url ?? "/", "http://127.0.0.1");
			const body = Buffer.concat(chunks);
			seen.push({
				method: req.method ?? "",
				path: url.pathname,
				query: url.searchParams,
				contentType: req.headers["content-type"],
				body,
			});
			if (url.pathname.startsWith("/c/") && req.method === "PUT") {
				stored.set(url.pathname.slice(3), body);
				res.setHeader("content-type", "application/json");
				res.end(JSON.stringify({ ok: true }));
				return;
			}
			if (url.pathname.startsWith("/l/") && req.method === "GET") {
				const token = url.pathname.slice(3);
				res.setHeader("content-type", "application/json");
				res.end(
					JSON.stringify({
						card: stored.has(token) ? { uploaded: Date.now() } : null,
						partial: null,
					}),
				);
				return;
			}
			if (url.pathname.startsWith("/c/") && req.method === "GET") {
				const hit = stored.get(url.pathname.slice(3));
				if (hit) {
					res.setHeader("content-type", "image/webp");
					res.end(hit);
					return;
				}
				res.statusCode = 404;
				res.end("not found");
				return;
			}
			if (url.pathname.startsWith("/p/") && req.method === "DELETE") {
				res.setHeader("content-type", "application/json");
				res.end(JSON.stringify({ deleted: 2, truncated: false }));
				return;
			}
			res.statusCode = 404;
			res.end();
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as { port: number };
	const cfg: CardLinkConfig = {
		base: `http://127.0.0.1:${port}`,
		keyId: "testkeyid",
		keySecret: "testsecret",
	};
	const key = FIXTURE_KEY.replace(/\.jpg$/, ".webp");
	const payload = Buffer.from("webp-card-bytes");
	try {
		assert.equal(await lookupCardObject(key, cfg), "absent");
		await storeCardObject(key, payload, "image/webp", {}, cfg);
		assert.equal(await lookupCardObject(key, cfg), "stored");
		assert.deepEqual(await readCardObject(key, cfg), payload);
		assert.equal(await purgeCardPrefix(FIXTURE_PREFIX, FIXTURE_KEEP, cfg), 2);
		const putCall = seen.find((s) => s.method === "PUT");
		assert.equal(putCall?.query.get("x-content-type"), "image/webp");
		assert.equal(putCall?.contentType, "image/webp");
		const purgeCall = seen.find((s) => s.method === "DELETE");
		assert.equal(
			purgeCall?.query.get("keep"),
			sealCardKey(FIXTURE_KEEP, cfg.keySecret),
		);
	} finally {
		server.closeAllConnections();
		server.close();
	}
});
