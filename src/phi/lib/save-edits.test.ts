import assert from "node:assert/strict";
import test from "node:test";
import { getInfo } from "./get-info";
import {
	keepBetterEdits,
	type ManualRecord,
	parseSaveEdits,
	recordBeats,
} from "./manual-score";
import { Save, type SavePayload } from "./save";
import {
	applySaveEdits,
	liveSaveEdits,
	rawLookup,
	syncedRecords,
} from "./save-edits";

function withCatalog(run: () => void) {
	const prevInfo = getInfo.ori_info;
	const prevSongs = getInfo.songsid;
	getInfo.ori_info = {
		"Credits.Frums.0": {
			id: "Credits.Frums.0",
			song: "Credits",
			chart: {
				IN: {
					id: "Credits.Frums.0",
					rank: "IN",
					charter: "",
					difficulty: 13.6,
				},
				AT: {
					id: "Credits.Frums.0",
					rank: "AT",
					charter: "",
					difficulty: 15.7,
				},
			},
		},
		"Glaciaxion.SunsetRay.0": {
			id: "Glaciaxion.SunsetRay.0",
			song: "Glaciaxion",
			chart: {
				IN: {
					id: "Glaciaxion.SunsetRay.0",
					rank: "IN",
					charter: "",
					difficulty: 12.6,
				},
			},
		},
	};
	getInfo.songsid = {
		"Credits.Frums.0": "Credits",
		"Glaciaxion.SunsetRay.0": "Glaciaxion",
	};
	try {
		run();
	} finally {
		getInfo.ori_info = prevInfo;
		getInfo.songsid = prevSongs;
	}
}

function blob(manualEdits?: unknown): SavePayload {
	return {
		session: "token",
		saveInfo: {
			PlayerId: "p",
			modifiedAt: { iso: new Date(0) },
			summary: { rankingScore: 13, challengeModeRank: 0, updatedAt: "" },
			gameFile: { url: "https://files.example/save/abc" },
		},
		gameRecord: {
			"Credits.Frums.0": [
				null,
				null,
				{ acc: 98.5, score: 960_000, fc: false },
				{ acc: 97, score: 940_000, fc: false },
			],
		},
		...(manualEdits !== undefined ? { manualEdits } : {}),
	} as SavePayload;
}

const edits = (
	records: ManualRecord[],
	updatedAt = "2026-12-14T00:00:00.000Z",
) => ({
	v: 1,
	records,
	updatedAt,
});

test("recordBeats compares accuracy, then score, then FC", () => {
	assert.equal(
		recordBeats({ acc: 99, score: 1 }, { acc: 98, score: 999_999 }),
		true,
	);
	assert.equal(
		recordBeats({ acc: 98, score: 990_000 }, { acc: 98, score: 980_000 }),
		true,
	);
	assert.equal(
		recordBeats({ acc: 98, score: 980_000 }, { acc: 98, score: 980_000 }),
		false,
	);
	assert.equal(
		recordBeats(
			{ acc: 98, score: 980_000, fc: true },
			{ acc: 98, score: 980_000, fc: false },
		),
		true,
	);
	assert.equal(
		recordBeats({ acc: 97.9999999, score: 9 }, { acc: 98, score: 1 }),
		true,
	);
});

test("parseSaveEdits keeps valid unique rows and rejects other shapes", () => {
	assert.equal(parseSaveEdits(undefined), undefined);
	assert.equal(parseSaveEdits({ v: 2, records: [] }), undefined);
	assert.equal(parseSaveEdits({ v: 1, records: [] }), undefined);
	const parsed = parseSaveEdits({
		v: 1,
		updatedAt: "x",
		records: [
			{ id: "A", rank: "IN", acc: 99.1234567 },
			{ id: "A", rank: "IN", acc: 50 },
			{ id: "B", rank: "XX", acc: 99 },
			{ id: "C", rank: "AT", acc: 101 },
			{ id: "D", rank: "AT", acc: 100, score: 1_000_000 },
		],
	});
	assert.deepEqual(parsed?.records, [
		{ id: "A", rank: "IN", acc: 99.123457 },
		{ id: "D", rank: "AT", acc: 100, score: 1_000_000, fc: true },
	]);
});

test("keepBetterEdits drops edits a synced score already matches", () => {
	const lookup = rawLookup(blob().gameRecord);
	const kept = keepBetterEdits(
		[
			{ id: "Credits.Frums.0", rank: "IN", acc: 98.5, score: 960_000 },
			{ id: "Credits.Frums.0", rank: "IN", acc: 98, score: 990_000 },
			{ id: "Credits.Frums.0", rank: "AT", acc: 99 },
			{ id: "Glaciaxion.SunsetRay.0", rank: "IN", acc: 90 },
		],
		lookup,
	);
	assert.deepEqual(
		kept.map((r) => `${r.id} ${r.rank}`),
		["Credits.Frums.0 AT", "Glaciaxion.SunsetRay.0 IN"],
	);
});

test("applySaveEdits overlays better edits, adds new charts and marks the save", () => {
	withCatalog(() => {
		const save = new Save(
			blob(
				edits([
					{ id: "Credits.Frums.0", rank: "AT", acc: 99.5, score: 990_000 },
					{ id: "Credits.Frums.0", rank: "IN", acc: 90 },
					{ id: "Glaciaxion.SunsetRay.0", rank: "IN", acc: 100 },
				]),
			),
		);
		const before = save.saveInfo.summary.rankingScore;
		const applied = applySaveEdits(save);
		assert.equal(applied.length, 2);
		assert.equal(save.gameRecord["Credits.Frums.0"]?.[3]?.acc, 99.5);
		assert.equal(save.gameRecord["Credits.Frums.0"]?.[3]?.score, 990_000);
		assert.equal(save.gameRecord["Credits.Frums.0"]?.[2]?.acc, 98.5);
		assert.equal(
			save.gameRecord["Glaciaxion.SunsetRay.0"]?.[2]?.score,
			1_000_000,
		);
		assert.equal(save.gameRecord["Glaciaxion.SunsetRay.0"]?.[2]?.fc, true);
		assert.equal(save.handEntered?.count, 2);
		assert.equal(
			save.handEntered?.rev,
			`${Date.parse("2026-12-14T00:00:00.000Z")}.2`,
		);
		assert.notEqual(save.saveInfo.summary.rankingScore, before);
		assert.equal(save.getRecord().length, 3);
	});
});

test("applySaveEdits leaves a save without live edits untouched", () => {
	withCatalog(() => {
		const plain = new Save(blob());
		assert.deepEqual(applySaveEdits(plain), []);
		assert.equal(plain.handEntered, undefined);
		assert.equal(plain.saveInfo.summary.rankingScore, 13);

		const beaten = new Save(
			blob(
				edits([
					{ id: "Credits.Frums.0", rank: "IN", acc: 98.5, score: 950_000 },
				]),
			),
		);
		assert.deepEqual(liveSaveEdits(beaten).records, []);
		assert.deepEqual(applySaveEdits(beaten), []);
		assert.equal(beaten.handEntered, undefined);
		assert.equal(beaten.gameRecord["Credits.Frums.0"]?.[2]?.score, 960_000);
	});
});

test("syncedRecords lists scored charts with the server's name and constant", () => {
	withCatalog(() => {
		const save = new Save({
			...blob(),
			gameRecord: {
				...blob().gameRecord,
				"Evanescent.LeaF.0": [
					null,
					null,
					{ acc: 98, score: 940_000, fc: false },
				],
			},
		} as SavePayload);
		const credits = syncedRecords(save).find((r) => r.rank === "AT");
		assert.equal(credits?.song, "Credits");
		assert.equal(credits?.difficulty, 15.7);
		assert.equal(
			syncedRecords(save).some((r) => r.id === "Evanescent.LeaF.0"),
			false,
		);
		assert.deepEqual(
			syncedRecords(save)
				.map((r) => `${r.id} ${r.rank} ${r.acc} ${r.score}`)
				.sort(),
			["Credits.Frums.0 AT 97 940000", "Credits.Frums.0 IN 98.5 960000"],
		);
	});
});
