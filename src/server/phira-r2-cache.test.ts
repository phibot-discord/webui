import assert from "node:assert/strict";
import test from "node:test";
import type { PhiraChart } from "@/lib/phira-account";
import {
	type PhiraR2Store,
	phiraChartR2Key,
	phiraImageR2Key,
	readPhiraChartCache,
	waitPhiraR2Writes,
	writePhiraChartCache,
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

	// Mismatched id or invalid JSON is treated as a miss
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
