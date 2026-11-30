import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { setRequestLocaleForTest } from "@/i18n/server";
import { readJsonWithTapWait, tapWaitFailed } from "@/lib/tap-wait";
import { freshHooks } from "./fresh-cookie";
import { tapWaitNdjson } from "./tap-stream";

beforeEach(() => {
	setRequestLocaleForTest("en");
});

afterEach(() => {
	setRequestLocaleForTest();
});

test("a result reaches the reader", async () => {
	const res = tapWaitNdjson("u1", async () => ({ ok: true, n: 1 }));
	const { data } = await readJsonWithTapWait(res, () => {});
	assert.deepEqual(data, { ok: true, n: 1 });
	assert.equal(tapWaitFailed(res, data), false);
});

test("a stream's writes come back as one pointer line just before its result, also when it fails", async (t) => {
	t.mock.method(console, "error", () => {});
	process.env.AUTH_SECRET ||= "t".repeat(32);
	const hooks = freshHooks(async () => undefined);
	const written = async () => {
		const nonce = await hooks.nonce();
		assert.ok(nonce);
		await hooks.record("A".repeat(22), nonce, Date.now());
	};
	for (const fails of [false, true]) {
		const res = tapWaitNdjson(
			"u1",
			async () => {
				await written();
				if (fails) throw new Error("boom");
				return { ok: true };
			},
			"render_failed",
		);
		const lines = (await res.text())
			.trim()
			.split("\n")
			.map((l) => JSON.parse(l));
		assert.equal(lines.length, 2);
		assert.equal(typeof lines[0].fresh, "string");
		assert.equal(
			fails ? lines[1].code : lines[1].ok,
			fails ? "render_failed" : true,
		);
	}
	const quiet = tapWaitNdjson("u1", async () => ({ ok: true }));
	assert.equal((await quiet.text()).includes("fresh"), false);
	assert.equal(quiet.headers.get("set-cookie"), null);
});

test("a thrown error becomes the fallback error line", async (t) => {
	t.mock.method(console, "error", () => {});
	const res = tapWaitNdjson(
		"u1",
		async () => {
			throw new Error("boom");
		},
		"render_failed",
	);
	const { data } = await readJsonWithTapWait(res, () => {});
	assert.equal(data.code, "render_failed");
	assert.equal(data.status, 502);
	assert.equal(tapWaitFailed(res, data), true);
});
