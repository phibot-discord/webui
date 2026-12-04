import assert from "node:assert/strict";
import test from "node:test";
import {
	computePhiraRev,
	fetchPhiraChart,
	fetchPhiraChartsByIds,
	fetchPhiraUser,
	PhiraApiError,
	phiraProxyConfig,
	searchPhiraUsers,
	shouldProxyPhiraUrl,
	syncPhiraPlayer,
} from "./phira-api";
import {
	type PhiraR2Store,
	phiraChartR2Key,
	waitPhiraR2Writes,
} from "./phira-r2-cache";

function jsonRes(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

test("fetchPhiraUser returns null on 404 and normalizes fields", async () => {
	const missing = await fetchPhiraUser(999999, async () => jsonRes({}, 404));
	assert.equal(missing, null);

	const user = await fetchPhiraUser(44, async () =>
		jsonRes({
			id: 44,
			name: "Alice",
			avatar: "https://files.phira.cn/av",
			badges: ["dev"],
			badgeNames: { dev: "Developer" },
			language: "zh-CN",
			bio: "hello",
			exp: 1234,
			rks: 15.4321,
			roles: 1,
			joined: "2023-05-01T00:00:00Z",
			last_login: "2026-04-01T00:00:00Z",
			follower_count: 10,
			following_count: 5,
		}),
	);
	assert.ok(user);
	assert.equal(user.id, 44);
	assert.equal(user.lastLogin, "2026-04-01T00:00:00Z");
	assert.equal(user.followerCount, 10);
	assert.deepEqual(user.badgeNames, { dev: "Developer" });
});

test("searchPhiraUsers surfaces 429 as PhiraApiError rate_limited", async () => {
	await assert.rejects(
		() => searchPhiraUsers("abc", 5, async () => jsonRes({}, 429)),
		(err: unknown) =>
			err instanceof PhiraApiError &&
			err.code === "rate_limited" &&
			err.status === 429,
	);
});

test("syncPhiraPlayer fetches user, pool, records, and charts and produces a deterministic rev", async () => {
	const seenPaths: string[] = [];
	const mockFetch = async (
		input: string | URL | Request,
	): Promise<Response> => {
		const url = new URL(typeof input === "string" ? input : input.toString());
		seenPaths.push(url.pathname + url.search);
		if (url.pathname === "/user/44") {
			return jsonRes({
				id: 44,
				name: "Player44",
				avatar: "https://files.phira.cn/avatar-44",
				rks: 15.1,
				joined: "2024-01-01T00:00:00Z",
				last_login: "2026-04-01T00:00:00Z",
			});
		}
		if (url.pathname === "/record/get-pool/44") {
			return jsonRes({
				rks: 15.25,
				bestPool: [{ record: 101, chart: 500, rks: 15.8 }],
				recentPool: [{ record: 102, chart: 501, rks: 14.7 }],
			});
		}
		if (url.pathname === "/record") {
			return jsonRes([
				{
					id: 102,
					player: 44,
					chart: 501,
					score: 992_000,
					accuracy: 0.992,
					perfect: 400,
					good: 1,
					bad: 0,
					miss: 0,
					max_combo: 401,
					full_combo: true,
					best: true,
					time: "2026-04-01T10:00:00Z",
				},
			]);
		}
		if (url.pathname === "/record/multi-get") {
			return jsonRes([
				{
					id: 101,
					player: 44,
					chart: 500,
					score: 1_000_000,
					accuracy: 1,
					perfect: 600,
					good: 0,
					bad: 0,
					miss: 0,
					max_combo: 600,
					full_combo: true,
					best: true,
					time: "2026-03-30T10:00:00Z",
				},
			]);
		}
		if (url.pathname === "/chart/multi-get") {
			return jsonRes([
				{
					id: 500,
					name: "Chart Five Hundred",
					level: "IN Lv.15",
					difficulty: 15.800001,
					charter: "CharterA",
					composer: "CompA",
					illustrator: "IllA",
					illustration: "https://files.phira.cn/ill-500",
					ranked: true,
					reviewed: true,
					stable: true,
				},
				{
					id: 501,
					name: "Chart Five Oh One",
					level: "SP Lv.?",
					difficulty: 14.7,
					charter: "CharterB",
					composer: "CompB",
					illustrator: "IllB",
					illustration: "https://files.phira.cn/ill-501",
					ranked: true,
				},
			]);
		}
		return jsonRes({}, 404);
	};

	const result = await syncPhiraPlayer(44, { fetchFn: mockFetch });
	assert.equal(result.snapshot.user.id, 44);
	assert.equal(result.snapshot.pool.rks, 15.25);
	assert.equal(result.snapshot.user.rks, 15.25);
	assert.equal(result.snapshot.charts["500"]?.difficulty, 15.8);
	assert.equal(result.snapshot.charts["501"]?.level, "SP Lv.?");
	assert.ok(result.snapshot.records["101"]);
	assert.ok(result.snapshot.records["102"]);
	assert.equal(result.freshRecords.length, 1);
	assert.ok(seenPaths.some((p) => p.startsWith("/record/multi-get?ids=101")));

	const rev1 = computePhiraRev({
		user: result.snapshot.user,
		pool: result.snapshot.pool,
		records: result.snapshot.records,
		recentIds: result.snapshot.recentIds,
	});
	assert.equal(result.snapshot.rev, rev1);
});

test("syncPhiraPlayer throws not_found when user does not exist", async () => {
	await assert.rejects(
		() =>
			syncPhiraPlayer(123456, {
				fetchFn: async () => jsonRes({}, 404),
			}),
		(err: unknown) =>
			err instanceof PhiraApiError &&
			err.code === "not_found" &&
			err.status === 404,
	);
});

test("fetchPhiraChart and fetchPhiraChartsByIds read permanent R2 cache first and persist misses", async () => {
	const map = new Map<string, Buffer>();
	const r2: PhiraR2Store = {
		read: async (key) => map.get(key),
		write: async (key, body) => {
			map.set(key, body);
		},
	};
	const hits: string[] = [];
	const mockFetch = async (
		input: string | URL | Request,
	): Promise<Response> => {
		const url = new URL(typeof input === "string" ? input : input.toString());
		hits.push(url.pathname + url.search);
		if (url.pathname === "/chart/500") {
			return jsonRes({
				id: 500,
				name: "Cached Song",
				level: "IN Lv.15",
				difficulty: 15.5,
				charter: "C",
				composer: "M",
				illustrator: "I",
				illustration: "https://phira.5wyxi.com/files/ill-500",
				ranked: true,
			});
		}
		if (url.pathname === "/chart/multi-get") {
			assert.equal(url.searchParams.get("ids"), "501");
			return jsonRes([
				{
					id: 501,
					name: "Second Song",
					level: "AT Lv.16",
					difficulty: 16.2,
					charter: "C2",
					composer: "M2",
					illustrator: "I2",
					illustration: "https://phira.5wyxi.com/files/ill-501",
					ranked: true,
				},
			]);
		}
		return jsonRes({}, 404);
	};

	// First call misses R2 -> fetches /chart/500 and stores permanently in R2
	const c1 = await fetchPhiraChart(500, mockFetch, r2);
	await waitPhiraR2Writes();
	assert.equal(c1?.name, "Cached Song");
	assert.ok(map.has(phiraChartR2Key(500)));
	assert.deepEqual(hits, ["/chart/500"]);

	// Second call hits R2 -> zero Phira API requests
	const c1Again = await fetchPhiraChart(500, mockFetch, r2);
	assert.equal(c1Again?.name, "Cached Song");
	assert.equal(hits.length, 1);

	// Multi-get for [500, 501] only fetches missing 501 from Phira and caches it too
	const batch = await fetchPhiraChartsByIds([500, 501], mockFetch, r2);
	await waitPhiraR2Writes();
	assert.deepEqual(
		batch.map((c) => c.id),
		[500, 501],
	);
	assert.ok(map.has(phiraChartR2Key(501)));
	assert.deepEqual(hits, ["/chart/500", "/chart/multi-get?ids=501"]);

	// Next multi-get for [500, 501] hits R2 for both -> zero Phira API requests
	const batchAgain = await fetchPhiraChartsByIds([500, 501], mockFetch, r2);
	assert.equal(batchAgain.length, 2);
	assert.equal(hits.length, 2);
});

test("phiraProxyConfig and shouldProxyPhiraUrl respect PHI_PROXY_KEY, PHIRA_PROXY_URL=off, and Phira host allowlist", () => {
	assert.equal(phiraProxyConfig({}), undefined);
	assert.deepEqual(phiraProxyConfig({ PHI_PROXY_KEY: "secret" }), {
		url: "https://sync.phibot.dev/phira-proxy",
		key: "secret",
	});
	assert.equal(
		phiraProxyConfig({ PHI_PROXY_KEY: "secret", PHIRA_PROXY_URL: "off" }),
		undefined,
	);
	assert.equal(
		phiraProxyConfig({ PHI_PROXY_KEY: "secret", PHIRA_PROXY_URL: "" }),
		undefined,
	);
	assert.deepEqual(
		phiraProxyConfig({
			PHI_PROXY_KEY: "secret",
			PHIRA_PROXY_URL: "https://custom.proxy/phira-proxy/",
		}),
		{ url: "https://custom.proxy/phira-proxy", key: "secret" },
	);
	assert.ok(
		shouldProxyPhiraUrl("https://phira.5wyxi.com/user/44", {
			PHI_PROXY_KEY: "secret",
		}),
	);
	assert.equal(
		shouldProxyPhiraUrl("https://evil.example/user/44", {
			PHI_PROXY_KEY: "secret",
		}),
		undefined,
	);
	assert.equal(
		shouldProxyPhiraUrl("http://phira.5wyxi.com/user/44", {
			PHI_PROXY_KEY: "secret",
		}),
		undefined,
	);
});

test("fetchPhiraUser retries transient 504 and network errors up to 3 attempts", async () => {
	let calls = 0;
	const user = await fetchPhiraUser(2, async () => {
		calls += 1;
		if (calls === 1) throw new DOMException("Timed out", "TimeoutError");
		if (calls === 2) return jsonRes({ error: "timeout" }, 504);
		return jsonRes({ id: 2, name: "Mivik", rks: 15.5 });
	});
	assert.equal(calls, 3);
	assert.equal(user?.name, "Mivik");
});

test("fetchPhiraChartsByIds preserves succeeded chunks when another chunk fails", async () => {
	const ids = Array.from({ length: 60 }, (_, i) => i + 1);
	const failedChunks: number[][] = [];
	const mockFetch = async (
		input: string | URL | Request,
	): Promise<Response> => {
		const url = new URL(typeof input === "string" ? input : input.toString());
		const reqIds = (url.searchParams.get("ids") ?? "").split(",").map(Number);
		// Second chunk (51..60) fails with 429; first chunk (1..50) succeeds
		if (reqIds[0] === 51) {
			return jsonRes({ error: "rate limited" }, 429);
		}
		return jsonRes(
			reqIds.map((id) => ({
				id,
				name: `Chart ${id}`,
				level: "IN Lv.15",
				difficulty: 15.5,
				illustration: `https://phira.5wyxi.com/files/ill-${id}`,
			})),
		);
	};

	const charts = await fetchPhiraChartsByIds(ids, mockFetch, undefined, {
		onChunkError: (chunk) => {
			failedChunks.push(chunk);
		},
	});
	assert.equal(charts.length, 50);
	assert.equal(charts[0]?.id, 1);
	assert.equal(charts[49]?.id, 50);
	assert.equal(failedChunks.length, 1);
	assert.equal(failedChunks[0]?.[0], 51);
});
