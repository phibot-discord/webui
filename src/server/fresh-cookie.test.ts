import assert from "node:assert/strict";
import test from "node:test";
import { FRESH_SCRIPT_COOKIE } from "@/lib/tap-wait";
import {
	decodeFresh,
	encodeFresh,
	FRESH_COOKIE,
	FRESH_MAX,
	type FreshEntry,
	type FreshJar,
	freshBatch,
	freshHooks,
	readFresh,
	withFresh,
} from "./fresh-cookie";
import { freshDigest } from "./kv";

process.env.AUTH_SECRET ||= "s".repeat(32);
const SECRET = process.env.AUTH_SECRET;

const D1 = freshDigest("phi:notes:u1");
const D2 = freshDigest("phi:userToken:u1");
const N1 = "AAAAAAAAAAAAAAAA";
const N2 = "BBBBBBBBBBBBBBBB";

function fakeJar(start: Record<string, string> = {}) {
	const cookies = { ...start };
	const sets: { name: string; value: string; maxAge: number }[] = [];
	let readonly = false;
	const jar: FreshJar = {
		get: (name) => {
			const value = cookies[name];
			return value == null ? undefined : { value };
		},
		set: (name, value, options) => {
			if (readonly)
				throw new Error("Cookies can only be modified in a Route Handler");
			assert.equal(options.httpOnly, true);
			assert.equal(options.sameSite, "lax");
			assert.equal(options.path, "/");
			sets.push({ name, value, maxAge: options.maxAge });
			cookies[name] = value;
		},
	};
	return {
		jar,
		sets,
		cookies,
		lock: () => {
			readonly = true;
		},
	};
}

async function withNow<T>(now: number, fn: () => Promise<T>): Promise<T> {
	const orig = Date.now;
	Date.now = () => now;
	try {
		return await fn();
	} finally {
		Date.now = orig;
	}
}

test("pointers round-trip through the signed cookie", () => {
	const entries: FreshEntry[] = [
		{ d: D1, n: N1, t: 1_700_000_000_000 },
		{ d: D2, n: N2, t: 1_700_000_000_123 },
	];
	const raw = encodeFresh(entries, SECRET);
	assert.deepEqual(decodeFresh(raw, SECRET), entries);
	assert.equal(raw.includes("phi:notes:u1"), false, "no key names");
	assert.equal(raw.includes(":"), false, "nothing of a key in it");
});

test("a tampered, unsigned, malformed or oversized cookie is ignored", () => {
	const raw = encodeFresh([{ d: D1, n: N1, t: 1_700_000_000_000 }], SECRET);
	const [payload = "", sig = ""] = raw.split("!");
	assert.deepEqual(
		decodeFresh(`${payload.replace(N1, N2)}!${sig}`, SECRET),
		[],
	);
	assert.deepEqual(decodeFresh(payload, SECRET), []);
	assert.deepEqual(decodeFresh(raw, "another-secret-another-secret"), []);
	assert.deepEqual(decodeFresh(`${raw}x`, SECRET), []);
	const junk = encodeFresh(
		[{ d: "not a digest", n: N1, t: 1 }] as FreshEntry[],
		SECRET,
	);
	assert.deepEqual(decodeFresh(junk, SECRET), []);
	const many = Array.from({ length: FRESH_MAX + 1 }, (_, i) => ({
		d: freshDigest(`phi:notes:${i}`),
		n: N1,
		t: 1_700_000_000_000 + i,
	}));
	assert.deepEqual(decodeFresh(encodeFresh(many, SECRET), SECRET), []);
	assert.deepEqual(decodeFresh("x".repeat(5_000), SECRET), []);
	assert.deepEqual(decodeFresh(undefined, SECRET), []);
});

test("a newer write of a key replaces its pointer, expired ones go, and at most 16 stay, newest first", () => {
	const now = 1_700_000_100_000;
	const old = { d: D2, n: N2, t: now - 70_000 };
	const first = { d: D1, n: N1, t: now - 10_000 };
	const again = { d: D1, n: N2, t: now };
	assert.deepEqual(withFresh([first, old], again, now), [again]);
	let list: FreshEntry[] = [];
	for (let i = 0; i < 20; i++) {
		list = withFresh(
			list,
			{ d: freshDigest(`phi:notes:${i}`), n: N1, t: now - 1_000 + i },
			now,
		);
	}
	assert.equal(list.length, FRESH_MAX);
	assert.equal(list[0]?.d, freshDigest("phi:notes:19"));
	assert.ok(list.every((e, i) => i === 0 || (list[i - 1]?.t ?? 0) >= e.t));
});

test("the two cookies are checked apart and merged, the newest pointer per key winning, 16 at most", () => {
	const now = 1_700_000_150_000;
	const own = [
		{ d: D1, n: N1, t: now - 5_000 },
		{ d: D2, n: N1, t: now - 4_000 },
	];
	const script = [{ d: D1, n: N2, t: now - 1_000 }];
	const merged = readFresh(
		fakeJar({
			[FRESH_COOKIE]: encodeFresh(own, SECRET),
			[FRESH_SCRIPT_COOKIE]: encodeFresh(script, SECRET),
		}).jar,
		SECRET,
		now,
	);
	assert.deepEqual(merged.incoming, [script[0], own[1]]);
	const forged = readFresh(
		fakeJar({
			[FRESH_COOKIE]: encodeFresh(own, SECRET),
			[FRESH_SCRIPT_COOKIE]: encodeFresh(script, "forged-secret-forged-secret"),
		}).jar,
		SECRET,
		now,
	);
	assert.deepEqual(
		forged.incoming,
		[own[1], own[0]],
		"a bad one is dropped alone",
	);
	const fill = (from: number) =>
		Array.from({ length: FRESH_MAX }, (_, i) => ({
			d: freshDigest(`phi:notes:${from + i}`),
			n: N1,
			t: now - 30_000 + from + i,
		}));
	const capped = readFresh(
		fakeJar({
			[FRESH_COOKIE]: encodeFresh(fill(0), SECRET),
			[FRESH_SCRIPT_COOKIE]: encodeFresh(fill(100), SECRET),
		}).jar,
		SECRET,
		now,
	);
	assert.equal(capped.incoming.length, FRESH_MAX);
	assert.equal(
		capped.incoming[0]?.d,
		freshDigest(`phi:notes:${100 + FRESH_MAX - 1}`),
	);
});

test("the hooks find a key's pointer only inside its window, and nothing without a request or a secret", async () => {
	const at = 1_700_000_200_000;
	const { jar } = fakeJar({
		[FRESH_COOKIE]: encodeFresh([{ d: D1, n: N1, t: at }], SECRET),
	});
	const hooks = freshHooks(async () => jar);
	await withNow(at + 1_000, async () => {
		assert.deepEqual(await hooks.lookup(D1), [{ nonce: N1, at }]);
		assert.deepEqual(await hooks.lookup(D2), []);
	});
	const later = fakeJar({
		[FRESH_COOKIE]: encodeFresh([{ d: D1, n: N1, t: at }], SECRET),
	});
	await withNow(at + 66_000, async () => {
		assert.deepEqual(await freshHooks(async () => later.jar).lookup(D1), []);
	});
	const none = freshHooks(async () => undefined);
	assert.deepEqual(await none.lookup(D1), []);
	assert.equal(await none.nonce(), undefined);
	const secret = process.env.AUTH_SECRET;
	delete process.env.AUTH_SECRET;
	try {
		assert.deepEqual(await hooks.lookup(D1), []);
	} finally {
		process.env.AUTH_SECRET = secret;
	}
});

test("an ordinary response rewrites only its own cookie, keeping what came in it, for about 70 s", async () => {
	const at = 1_700_000_300_000;
	const { jar, sets } = fakeJar({
		[FRESH_COOKIE]: encodeFresh(
			[
				{ d: D1, n: N1, t: at - 5_000 },
				{ d: D2, n: N1, t: at - 4_000 },
			],
			SECRET,
		),
		[FRESH_SCRIPT_COOKIE]: encodeFresh(
			[{ d: freshDigest("phi:save:x"), n: N2, t: at - 3_000 }],
			SECRET,
		),
	});
	const hooks = freshHooks(async () => jar);
	await withNow(at, async () => {
		const nonce = await hooks.nonce();
		assert.ok(nonce && /^[A-Za-z0-9_-]{16}$/.test(nonce));
		await hooks.record(D1, nonce, at);
		assert.deepEqual(
			sets.map((s) => s.name),
			[FRESH_COOKIE],
		);
		const last = sets.at(-1);
		assert.ok(last);
		assert.equal(last.maxAge, 70);
		assert.deepEqual(decodeFresh(last.value, SECRET), [
			{ d: D1, n: nonce, t: at },
			{ d: D2, n: N1, t: at - 4_000 },
		]);
		assert.notEqual(await hooks.nonce(), nonce, "a new nonce per write");
	});
});

test("a render that cannot set cookies records nothing and stops asking for copies", async () => {
	const { jar, sets, lock } = fakeJar();
	lock();
	const hooks = freshHooks(async () => jar);
	const nonce = await hooks.nonce();
	assert.ok(nonce);
	await hooks.record(D1, nonce, Date.now());
	assert.equal(sets.length, 0);
	assert.equal(await hooks.nonce(), undefined);
});

test("inside a stream each write gets its own nonce, and the pointers are gathered into one line, never a cookie", async () => {
	const at = 1_700_000_400_000;
	const { jar, sets } = fakeJar({
		[FRESH_SCRIPT_COOKIE]: encodeFresh(
			[{ d: D2, n: N1, t: at - 2_000 }],
			SECRET,
		),
	});
	const hooks = freshHooks(async () => jar);
	const batch = freshBatch();
	assert.ok(batch);
	assert.equal(batch.line(), undefined, "nothing written, no line");
	await withNow(at, () =>
		batch.run(async () => {
			const a = await hooks.nonce();
			const b = await hooks.nonce();
			assert.ok(a && b && a !== b);
			await hooks.record(D1, a, at);
			await hooks.record(D1, b, at + 1);
		}),
	);
	assert.equal(sets.length, 0);
	const line = batch.line();
	assert.ok(line);
	const entries = decodeFresh(line.fresh, SECRET);
	assert.equal(entries.length, 2);
	assert.equal(entries[0]?.d, D1);
	assert.equal(entries[0]?.t, at + 1, "the later write of the key wins");
	assert.deepEqual(
		entries[1],
		{ d: D2, n: N1, t: at - 2_000 },
		"and keeps the stream cookie's own",
	);
});
