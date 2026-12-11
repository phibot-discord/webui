import assert from "node:assert/strict";
import test from "node:test";
import { compileChart } from "./chart";
import { comboAt, judgeTimes } from "./combo";

const still = (start: number, start2 = 0) => [
	{ startTime: -999999, endTime: 1e9, start, end: start, start2, end2: start2 },
];

const note = (type: number, time: number, holdTime = 0) => ({
	type,
	time,
	positionX: 0,
	holdTime,
	speed: 1,
	floorPosition: 0,
});

function chartOf(notes: ReturnType<typeof note>[]) {
	return compileChart({
		formatVersion: 3,
		offset: 0,
		judgeLineList: [
			{
				bpm: 120,
				judgeLineMoveEvents: still(0.5, 0.5),
				judgeLineRotateEvents: still(0),
				judgeLineDisappearEvents: still(1),
				speedEvents: [{ startTime: 0, endTime: 1e9, value: 1 }],
				notesAbove: notes,
				notesBelow: [],
			},
		],
	});
}

test("taps count when they are hit and holds count when they end", () => {
	const judged = judgeTimes(
		chartOf([note(2, 128), note(1, 64), note(3, 96, 128)]),
	);
	assert.deepEqual([...judged], [1, 2, 3.5]);
	assert.equal(comboAt(judged, 0.99), 0);
	assert.equal(comboAt(judged, 1), 1);
	assert.equal(comboAt(judged, 3), 2);
	assert.equal(comboAt(judged, 3.5), 3);
	assert.equal(comboAt(judged, 100), 3);
});

test("a hit limit freezes the combo before the notes it cuts off", () => {
	const judged = judgeTimes(chartOf([note(1, 64), note(1, 128), note(1, 192)]));
	assert.equal(comboAt(judged, 10, 2), 1);
	assert.equal(comboAt(judged, 10, 2.5), 2);
	assert.equal(comboAt(judged, 1.5, 2.5), 1);
});

test("a chart with no notes never counts", () => {
	const judged = judgeTimes(chartOf([]));
	assert.equal(comboAt(judged, 10), 0);
});
