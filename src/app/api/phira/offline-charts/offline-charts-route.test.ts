import assert from "node:assert/strict";
import test from "node:test";
import { resetRateLimitForTest } from "@/server/rate-limit";
import { resetSuonasiCacheForTest } from "@/server/suonasi-api";
import { resetSuonasiOfflinePacksForTest } from "@/server/suonasi-offline-packs";
import { GET } from "./route";

const MINUTE = 60_000;

function savedCopies(ageMs: number): string {
	const fetchedAt = new Date(Date.now() - ageMs).toISOString();
	const table = { revision: 116, version: "v1.10.1", fetchedAt };
	const id = "-66";
	const kv = new Map([
		[
			"phi:suonasiCatalog:v1",
			JSON.stringify({
				...table,
				total: 1,
				charts: [{ id, name: "Saved", difficulty: 18, isOffline: true }],
			}),
		],
		[
			"phi:suonasiOfflineList:v1",
			JSON.stringify({ ...table, charts: [{ id, name: "Saved", size: 1 }] }),
		],
	]);
	(globalThis as Record<string, unknown>).__phiDataHost = Promise.resolve({
		store: {
			get: async (key: string) => kv.get(key),
			set: async (key: string, value: string) => {
				kv.set(key, value);
			},
		},
	});
	resetRateLimitForTest();
	resetSuonasiCacheForTest();
	resetSuonasiOfflinePacksForTest();
	return fetchedAt;
}

test("the offline list sends its save date only when Suonasi can't be reached", async () => {
	const env = { ...process.env };
	process.env.SUONASI_API_URL = "http://127.0.0.1:1";
	process.env.SUONASI_BOT_ID = "a".repeat(32);
	process.env.SUONASI_BOT_SECRET = "b".repeat(64);
	const list = async () => {
		const res = await GET(
			new Request("http://localhost/api/phira/offline-charts"),
		);
		assert.equal(res.status, 200);
		return (await res.json()) as { savedAt?: string; charts: unknown[] };
	};
	try {
		savedCopies(MINUTE);
		const current = await list();
		assert.equal(current.charts.length, 1);
		assert.equal("savedAt" in current, false);

		const savedAt = savedCopies(90 * MINUTE);
		const old = await list();
		assert.equal(old.charts.length, 1);
		assert.equal(old.savedAt, savedAt);
	} finally {
		process.env = env;
	}
});
