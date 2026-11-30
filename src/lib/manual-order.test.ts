import assert from "node:assert/strict";
import test from "node:test";
import type { ChartLevel } from "./chart-catalog";
import {
	type ManualOrder,
	orderByConstant,
	parseManualOrder,
} from "./manual-order";

type Item = {
	name: string;
	song: string;
	rank: ChartLevel;
	difficulty?: number;
};

const item = (
	name: string,
	song: string,
	rank: ChartLevel,
	difficulty?: number,
): Item => ({ name, song, rank, difficulty });

function names(items: Item[], order: ManualOrder, locale = "en") {
	return orderByConstant(items, (i) => i, order, locale).map((i) => i.name);
}

test("descending puts the highest constant first, ascending the lowest", () => {
	const items = [
		item("a", "Alpha", "IN", 15.2),
		item("b", "Beta", "AT", 16.4),
		item("c", "Gamma", "HD", 9.8),
		item("d", "Delta", "EZ", 3.1),
	];
	assert.deepEqual(names(items, "desc"), ["b", "a", "c", "d"]);
	assert.deepEqual(names(items, "asc"), ["d", "c", "a", "b"]);
});

test("equal constants go by title, then EZ, HD, IN, AT, in both directions", () => {
	const items = [
		item("b-in", "Beta", "IN", 15),
		item("a-at", "Alpha", "AT", 15),
		item("a-in", "Alpha", "IN", 15),
		item("a-hd", "Alpha", "HD", 15),
		item("a-ez", "Alpha", "EZ", 15),
		item("top", "Zeta", "AT", 16),
	];
	const ties = ["a-ez", "a-hd", "a-in", "a-at", "b-in"];
	assert.deepEqual(names(items, "desc"), ["top", ...ties]);
	assert.deepEqual(names(items, "asc"), [...ties, "top"]);
});

test("rows without a constant come last in both directions, in their own order", () => {
	const items = [
		item("x1", "Missing B", "IN"),
		item("a", "Alpha", "IN", 12),
		item("x2", "Missing A", "AT"),
		item("b", "Beta", "IN", 14),
	];
	assert.deepEqual(names(items, "desc"), ["b", "a", "x1", "x2"]);
	assert.deepEqual(names(items, "asc"), ["a", "b", "x1", "x2"]);
});

test("titles compare by the locale, not by code unit", () => {
	const items = [
		item("banana", "Banana", "IN", 10),
		item("apple", "apple", "IN", 10),
		item("zed", "Zed", "IN", 10),
		item("aumlaut", "\u00e4rger", "IN", 10),
	];
	assert.deepEqual(names(items, "desc", "de"), [
		"apple",
		"aumlaut",
		"banana",
		"zed",
	]);
	assert.deepEqual(names(items, "desc", "sv"), [
		"apple",
		"banana",
		"zed",
		"aumlaut",
	]);
});

test("identical keys keep their original order and the input is not touched", () => {
	const items = [
		item("first", "Same", "IN", 13),
		item("second", "Same", "IN", 13),
		item("third", "Same", "IN", 13),
	];
	const before = items.map((i) => i.name);
	assert.deepEqual(names(items, "desc"), ["first", "second", "third"]);
	assert.deepEqual(names(items, "asc"), ["first", "second", "third"]);
	assert.deepEqual(
		items.map((i) => i.name),
		before,
	);
});

test("the key can be read from a wrapped item", () => {
	const rows = [
		{ row: { rank: "IN" as const }, song: "Low", difficulty: 8 },
		{ row: { rank: "IN" as const }, song: "High", difficulty: 15 },
	];
	const sorted = orderByConstant(
		rows,
		(r) => ({ song: r.song, rank: r.row.rank, difficulty: r.difficulty }),
		"desc",
		"en",
	);
	assert.deepEqual(
		sorted.map((r) => r.song),
		["High", "Low"],
	);
});

test("only the two known orders are read back from storage", () => {
	assert.equal(parseManualOrder("asc"), "asc");
	assert.equal(parseManualOrder("desc"), "desc");
	assert.equal(parseManualOrder("up"), undefined);
	assert.equal(parseManualOrder(""), undefined);
	assert.equal(parseManualOrder(null), undefined);
	assert.equal(parseManualOrder(undefined), undefined);
});
