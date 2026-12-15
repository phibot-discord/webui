import assert from "node:assert/strict";
import test from "node:test";
import {
	BYPASS_CACHE_COOLDOWN_MS,
	claimCooldown,
	cooldownClock,
	cooldownRemaining,
	REFRESH_COOLDOWN_MS,
	retryAfterSec,
} from "./cooldown";

function memStore() {
	const map = new Map<string, { exp: number }>();
	return {
		async set(
			key: string,
			_value: unknown,
			opts?: { nx?: boolean; ttlMs?: number },
		) {
			const now = Date.now();
			const cur = map.get(key);
			if (opts?.nx && cur && cur.exp > now) return null;
			map.set(key, {
				exp: opts?.ttlMs != null ? now + opts.ttlMs : Number.POSITIVE_INFINITY,
			});
			return "OK";
		},
		async ttlMs(key: string) {
			const cur = map.get(key);
			if (!cur) return 0;
			const n = cur.exp - Date.now();
			// biome-ignore lint/complexity/useMathMinMax: NaN must read as 0, which Math.max would not do
			return n > 0 ? n : 0;
		},
	};
}

test("claimCooldown locks on the store and reports remaining from ttl", async () => {
	const store = memStore();
	const first = await claimCooldown(store, "k", 5_000);
	assert.equal(first.ok, true);
	assert.ok(first.remainMs > 4_000);
	assert.ok(first.remainMs <= 5_000);
	assert.equal(retryAfterSec(first.remainMs), Math.ceil(first.remainMs / 1000));
});

test("claimCooldown rejects a second claim until ttl expires", async () => {
	const store = memStore();
	await claimCooldown(store, "k", 60_000);
	const second = await claimCooldown(store, "k", 60_000);
	assert.equal(second.ok, false);
	assert.ok(second.remainMs > 0);
	assert.ok(second.remainMs <= 60_000);
	assert.equal(retryAfterSec(second.remainMs) >= 1, true);
});

test("cooldownRemaining is 0 when unlocked", async () => {
	const store = memStore();
	assert.equal(await cooldownRemaining(store, "missing"), 0);
});

test("cache bypass cools down for 3 hours, refresh for 2 minutes", () => {
	assert.equal(BYPASS_CACHE_COOLDOWN_MS, 3 * 60 * 60 * 1000);
	assert.equal(REFRESH_COOLDOWN_MS, 2 * 60 * 1000);
});

test("the countdown reads as minutes and seconds, with hours when there are any", () => {
	assert.equal(cooldownClock(BYPASS_CACHE_COOLDOWN_MS), "3:00:00");
	assert.equal(cooldownClock(BYPASS_CACHE_COOLDOWN_MS - 1), "3:00:00");
	assert.equal(cooldownClock(2 * 3600_000 + 5 * 60_000 + 9_000), "2:05:09");
	assert.equal(cooldownClock(3600_000), "1:00:00");
	assert.equal(cooldownClock(3600_000 - 1_000), "59:59");
	assert.equal(cooldownClock(REFRESH_COOLDOWN_MS), "2:00");
	assert.equal(cooldownClock(61_000), "1:01");
	assert.equal(cooldownClock(9_000), "0:09");
	assert.equal(cooldownClock(1), "0:01");
	assert.equal(cooldownClock(0), "0:01", "never 0 while still cooling");
});

test("next dev never holds a cooldown, so refresh and bypass can run back to back", async () => {
	const env = process.env as Record<string, string | undefined>;
	const before = env.NODE_ENV;
	env.NODE_ENV = "development";
	try {
		const store = memStore();
		for (let i = 0; i < 3; i++) {
			assert.deepEqual(
				await claimCooldown(store, "webRefresh:u", REFRESH_COOLDOWN_MS),
				{ ok: true, remainMs: 0 },
			);
		}
		assert.equal(await cooldownRemaining(store, "webRefresh:u"), 0);
	} finally {
		if (before === undefined) delete env.NODE_ENV;
		else env.NODE_ENV = before;
	}
	const store = memStore();
	assert.equal(
		(await claimCooldown(store, "webRefresh:u", REFRESH_COOLDOWN_MS)).ok,
		true,
	);
	assert.equal(
		(await claimCooldown(store, "webRefresh:u", REFRESH_COOLDOWN_MS)).ok,
		false,
	);
});
