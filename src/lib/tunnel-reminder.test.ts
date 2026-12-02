import assert from "node:assert/strict";
import test from "node:test";
import {
	dismissReminder,
	earliestEnd,
	readTunnelEnd,
	reminderDismissed,
	reminderStage,
	tunnelEndCookie,
} from "./tunnel-reminder";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-02T12:00:00.000Z");

test("the cookie carries the end of the tunnel that ends first, and is dropped when none is running", () => {
	const end = earliestEnd(
		[
			{ expiresAt: new Date(NOW + 20 * DAY).toISOString() },
			{ expiresAt: new Date(NOW + 3 * DAY).toISOString() },
			{ expiresAt: new Date(NOW - DAY).toISOString() },
		],
		NOW,
	);
	assert.equal(end, NOW + 3 * DAY);
	const set = tunnelEndCookie(end, NOW, true);
	assert.match(
		set,
		/^phi-tunnel-end=\d+; Max-Age=345600; Path=\/; SameSite=Lax; Secure$/,
	);
	assert.equal(readTunnelEnd(`a=1; ${set.split(";")[0]}; b=2`), end);
	assert.equal(earliestEnd([], NOW), null);
	assert.match(
		tunnelEndCookie(null, NOW, false),
		/^phi-tunnel-end=; Max-Age=0; Path=\/; SameSite=Lax$/,
	);
	assert.equal(readTunnelEnd("phi-tunnel-end=; x=1"), null);
	assert.equal(readTunnelEnd("phi-tunnel-end=abc"), null);
});

test("the reminder shows in the last five days, once more on the last day, and stays away once dismissed", () => {
	assert.equal(reminderStage(NOW + 6 * DAY, NOW), null);
	assert.equal(reminderStage(NOW + 5 * DAY, NOW), "soon");
	assert.equal(reminderStage(NOW + DAY / 2, NOW), "last");
	assert.equal(reminderStage(NOW - 1, NOW), null);
	assert.equal(reminderStage(null, NOW), null);
	const store = new Map<string, string>();
	const storage = {
		getItem: (k: string) => store.get(k) ?? null,
		setItem: (k: string, v: string) => void store.set(k, v),
	};
	const end = NOW + 4 * DAY;
	assert.equal(reminderDismissed(storage, end, "soon"), false);
	dismissReminder(storage, end, "soon");
	assert.equal(reminderDismissed(storage, end, "soon"), true);
	assert.equal(reminderDismissed(storage, end, "last"), false);
	assert.equal(reminderDismissed(storage, end + DAY, "soon"), false);
});
