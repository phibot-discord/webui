import assert from "node:assert/strict";
import test from "node:test";
import { diffBackupRecords } from "./backup-diff";

const meta = (id: string, rank: string) => ({
	song: id.replace(/\.0$/, ""),
	constant: rank === "AT" ? 16 : 15,
});

test("diffBackupRecords reports identical saves cleanly", () => {
	const cur = {
		"songA.0": [null, null, { score: 995_000, acc: 99.5, fc: true }],
	};
	const diff = diffBackupRecords(cur, cur, meta, 0);
	assert.equal(diff.same, true);
	assert.equal(diff.totalChanges, 0);
	assert.equal(diff.changes.length, 0);
});

test("diffBackupRecords classifies gain, loss, added, removed and tracks FC/AP deltas", () => {
	const current = {
		"higherInBackup.0": [null, null, { score: 950_000, acc: 98.0, fc: false }],
		"lowerInBackup.0": [null, null, { score: 1_000_000, acc: 100.0, fc: true }],
		"onlyCurrent.0": [null, null, { score: 980_000, acc: 99.1, fc: true }],
	};
	const backup = {
		"higherInBackup.0": [null, null, { score: 990_000, acc: 99.5, fc: true }],
		"lowerInBackup.0": [null, null, { score: 970_000, acc: 98.5, fc: false }],
		"onlyBackup.0": [null, null, { score: 1_000_000, acc: 100.0, fc: true }],
	};
	const diff = diffBackupRecords(current, backup, meta, -0.05);
	assert.equal(diff.same, false);
	assert.equal(diff.gains, 1);
	assert.equal(diff.losses, 1);
	assert.equal(diff.added, 1);
	assert.equal(diff.removed, 1);
	assert.equal(diff.fcDelta, 0);
	assert.equal(diff.apDelta, 0);
	assert.equal(diff.rksDelta, -0.05);
	assert.deepEqual(
		diff.changes.map((c) => [c.song, c.kind]),
		[
			["onlyCurrent", "removed"],
			["lowerInBackup", "loss"],
			["higherInBackup", "gain"],
			["onlyBackup", "added"],
		],
	);
});
