import assert from "node:assert/strict";
import test from "node:test";
import {
	readJsonWithTapWait,
	tapWaitFailed,
	tapWaitHttpStatus,
} from "./tap-wait";

test("readJsonWithTapWait reports taptap phase then the final object", async () => {
	const body = `{"phase":"taptap"}\n${JSON.stringify({ ok: true, lastSynced: "x" })}\n`;
	const res = new Response(body, {
		headers: { "content-type": "application/x-ndjson; charset=utf-8" },
	});
	let notes = 0;
	const out = await readJsonWithTapWait(res, () => {
		notes += 1;
	});
	assert.equal(notes, 1);
	assert.equal(out.data.ok, true);
	assert.equal(out.data.lastSynced, "x");
	assert.equal(tapWaitFailed(res, out.data), false);
});

test("a stream's pointer line becomes a script cookie and is not taken for the result", async () => {
	const set: string[] = [];
	const g = globalThis as Record<string, unknown>;
	g.location = { protocol: "https:" };
	g.document = {
		set cookie(line: string) {
			set.push(line);
		},
	};
	try {
		const body = `{"phase":"taptap"}\n{"fresh":"abc.def~ghi!sig_-"}\n{"ok":true}\n`;
		const res = new Response(body, {
			headers: { "content-type": "application/x-ndjson; charset=utf-8" },
		});
		const out = await readJsonWithTapWait(res, () => undefined);
		assert.deepEqual(out.data, { ok: true });
		assert.deepEqual(set, [
			"phi-fresh-s=abc.def~ghi!sig_-; Path=/; Max-Age=70; SameSite=Lax; Secure",
		]);
		g.location = { protocol: "http:" };
		const cut = new Response(`{"fresh":"a;b=c"}\n{"fresh":"x!y"}\n`, {
			headers: { "content-type": "application/x-ndjson; charset=utf-8" },
		});
		const lost = await readJsonWithTapWait(cut, () => undefined);
		assert.equal(lost.data.code, "stream_incomplete");
		assert.deepEqual(set.slice(1), [
			"phi-fresh-s=x!y; Path=/; Max-Age=70; SameSite=Lax",
		]);
	} finally {
		delete g.document;
		delete g.location;
	}
});

test("readJsonWithTapWait keeps JSON error responses", async () => {
	const res = new Response(
		JSON.stringify({ error: "unauthorized", code: "unauthorized" }),
		{
			status: 401,
			headers: { "content-type": "application/json" },
		},
	);
	let notes = 0;
	const out = await readJsonWithTapWait(res, () => {
		notes += 1;
	});
	assert.equal(notes, 0);
	assert.equal(out.httpStatus, 401);
	assert.equal(tapWaitFailed(res, out.data), true);
});

test("a stream that ends after only the waiting notice is a failure", async () => {
	const res = new Response(`{"phase":"taptap"}\n`, {
		headers: { "content-type": "application/x-ndjson; charset=utf-8" },
	});
	const out = await readJsonWithTapWait(res, () => undefined);
	assert.equal(tapWaitFailed(res, out.data), true);
	assert.equal(out.data.code, "stream_incomplete");
});

test("an empty stream is a failure", async () => {
	const res = new Response("", {
		headers: { "content-type": "application/x-ndjson; charset=utf-8" },
	});
	const out = await readJsonWithTapWait(res, () => undefined);
	assert.equal(tapWaitFailed(res, out.data), true);
	assert.equal(out.data.code, "stream_incomplete");
});

test("tapWaitHttpStatus prefers numeric payload status", () => {
	assert.equal(
		tapWaitHttpStatus(
			{ status: 200 },
			{ status: 429, code: "refresh_cooldown" },
		),
		429,
	);
	assert.equal(tapWaitHttpStatus({ status: 200 }, { status: "bound" }), 200);
});
