import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import {
	type AccAvgMap,
	type AvgQuery,
	bandAverages,
	resetBandAvgForTest,
} from "./band-avg";

const BAND = { minRks: 15.05, maxRks: 15.15 };
const HOUR = 60 * 60 * 1000;
const settle = () => new Promise((resolve) => setImmediate(resolve));

function upstream(answer: (id: string) => number | null = () => 98.5) {
	const asked: string[][] = [];
	const fetchAvg = async ({ songIds }: AvgQuery): Promise<AccAvgMap | null> => {
		asked.push(songIds);
		return Object.fromEntries(
			songIds.map((id) => [id, { IN: { accAvg: answer(id), count: 3 } }]),
		);
	};
	return { asked, fetchAvg };
}

function memoryKv() {
	const kv = new Map<string, string>();
	const ttl = new Map<string, number | undefined>();
	return {
		kv,
		ttl,
		db: {
			get: async (key: string) => kv.get(key),
			set: async (key: string, value: string, ttlMs?: number) => {
				kv.set(key, value);
				ttl.set(key, ttlMs);
			},
		} as never,
	};
}

function clock(t: TestContext) {
	resetBandAvgForTest();
	t.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
}

test("players in one band share averages, and only songs nobody asked for are fetched", async (t) => {
	clock(t);
	const { asked, fetchAvg } = upstream();
	const first = await bandAverages(
		{ songIds: ["A.0", "B.0"], ...BAND },
		fetchAvg,
	);
	assert.equal(first?.["A.0"]?.IN?.accAvg, 98.5);
	await bandAverages({ songIds: ["B.0", "A.0"], ...BAND }, fetchAvg);
	const third = await bandAverages(
		{ songIds: ["B.0", "C.0"], ...BAND },
		fetchAvg,
	);
	assert.deepEqual(asked, [["A.0", "B.0"], ["C.0"]]);
	assert.deepEqual(Object.keys(third ?? {}), ["B.0", "C.0"]);
	await bandAverages(
		{ songIds: ["A.0"], minRks: 15.1, maxRks: 15.2 },
		fetchAvg,
	);
	assert.equal(asked.length, 3);
});

test("another instance reads the band from KV instead of asking again", async (t) => {
	clock(t);
	const { asked, fetchAvg } = upstream((id) => (id === "A.0" ? 97.25 : 99));
	const { kv, ttl, db } = memoryKv();
	const query = { songIds: ["A.0", "B.0"], ...BAND };
	const fresh = await bandAverages(query, fetchAvg, db);
	await settle();
	assert.deepEqual([...kv.keys()], ["phi:lb:avg:v1:15.05-15.15"]);
	assert.equal(ttl.get("phi:lb:avg:v1:15.05-15.15"), 24 * HOUR);
	resetBandAvgForTest();
	assert.deepEqual(await bandAverages(query, fetchAvg, db), fresh);
	assert.equal(asked.length, 1);
});

test("averages over 6 h old are served at once and refreshed behind the card; over 24 h they are fetched first", async (t) => {
	clock(t);
	let value = 98;
	const { asked, fetchAvg } = upstream(() => value);
	const query = { songIds: ["A.0"], ...BAND };
	await bandAverages(query, fetchAvg);
	value = 99;
	t.mock.timers.tick(7 * HOUR);
	const old = await bandAverages(query, fetchAvg);
	assert.equal(old?.["A.0"]?.IN?.accAvg, 98);
	await settle();
	assert.equal(asked.length, 2);
	const renewed = await bandAverages(query, fetchAvg);
	assert.equal(renewed?.["A.0"]?.IN?.accAvg, 99);
	value = 97;
	t.mock.timers.tick(25 * HOUR);
	const late = await bandAverages(query, fetchAvg);
	assert.equal(late?.["A.0"]?.IN?.accAvg, 97);
});

test("a song without an average is asked for again after ten minutes", async (t) => {
	clock(t);
	const { asked, fetchAvg } = upstream(() => null);
	const query = { songIds: ["A.0"], ...BAND };
	const empty = await bandAverages(query, fetchAvg);
	assert.deepEqual(empty, { "A.0": {} });
	await bandAverages(query, fetchAvg);
	assert.equal(asked.length, 1);
	t.mock.timers.tick(11 * 60 * 1000);
	await bandAverages(query, fetchAvg);
	assert.equal(asked.length, 2);
});

test("a failed fetch is null and stores nothing, and junk in KV is ignored", async (t) => {
	clock(t);
	const { kv, db } = memoryKv();
	kv.set(
		"phi:lb:avg:v1:15.05-15.15",
		JSON.stringify({ v: 1, songs: { "A.0": "junk", "B.0": [null, 4] } }),
	);
	const before = new Map(kv);
	const query = { songIds: ["A.0", "B.0"], ...BAND };
	assert.equal(await bandAverages(query, async () => null, db), null);
	await settle();
	assert.deepEqual(kv, before);
});
