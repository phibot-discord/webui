import assert from "node:assert/strict";
import test from "node:test";
import {
	cacheableAnswer,
	cachedReady,
	cacheReady,
	chinaDay,
	dismissSoon,
	evaluateRecap,
	forgetRecapNote,
	markRecapOpened,
	onRecapPage,
	opensIn,
	postponeReady,
	type RecapNoteInput,
	readRecapStored,
	recapAnswer,
	recapNotice,
	visitRecap,
} from "./recap-note";
import { REVIEW_OPENS_AT, reviewWindow } from "./review-window";

function withStore(run: (store: Map<string, string>) => void) {
	const g = globalThis as { window?: unknown };
	const before = g.window;
	const store = new Map<string, string>();
	g.window = {
		localStorage: {
			getItem: (k: string) => store.get(k) ?? null,
			setItem: (k: string, v: string) => store.set(k, v),
			removeItem: (k: string) => store.delete(k),
		},
	};
	forgetRecapNote();
	try {
		run(store);
	} finally {
		forgetRecapNote();
		g.window = before;
	}
}

const at = (iso: string) => Date.parse(iso);
const BEFORE = at("2026-11-30T15:59:59.999Z");
const OPEN = at("2026-11-30T16:00:00.000Z");

function notice(now: number, over: Partial<RecapNoteInput> = {}) {
	return recapNotice({
		phase: reviewWindow(now),
		now,
		here: false,
		signedIn: true,
		fromTimer: false,
		stored: readRecapStored(),
		...over,
	});
}

test("the answer is kept for one day and a dismissal for the year", () => {
	withStore(() => {
		assert.equal(readRecapStored().opened, false);
		assert.equal(cachedReady("2026-12-01"), undefined);
		cacheReady("2026-12-01", true);
		assert.equal(cachedReady("2026-12-01"), true);
		assert.equal(cachedReady("2026-12-02"), undefined);
		cacheReady("2026-12-02", false);
		assert.equal(cachedReady("2026-12-02"), false);
		markRecapOpened();
		assert.equal(readRecapStored().opened, true);
	});
});

test("the day is counted in China time, which turns over at 16:00 UTC", () => {
	assert.equal(chinaDay(at("2026-12-01T15:59:59.999Z")), "2026-12-01");
	assert.equal(chinaDay(at("2026-12-01T16:00:00.000Z")), "2026-12-02");
	assert.equal(chinaDay(at("2026-11-30T15:59:59.999Z")), "2026-11-30");
	assert.equal(chinaDay(at("2026-11-30T16:00:00.000Z")), "2026-12-01");
	assert.equal(chinaDay(at("2026-12-31T16:00:00.000Z")), "2027-01-01");
});

test("before the window a signed-in player gets the coming-soon note once", () => {
	withStore(() => {
		assert.equal(notice(BEFORE), "soon");
		dismissSoon();
		assert.equal(notice(BEFORE), null);
		assert.equal(readRecapStored().opened, false);
	});
});

test("the coming-soon note needs a signed-in player and never shows on the recap page", () => {
	withStore(() => {
		assert.equal(notice(BEFORE, { signedIn: false }), null);
		assert.equal(notice(BEFORE, { here: true }), null);
		assert.equal(notice(BEFORE), "soon");
	});
});

test("dismissing the coming-soon note does not count as opening the recap", () => {
	withStore(() => {
		dismissSoon();
		assert.deepEqual(readRecapStored(), {
			opened: false,
			soonDismissed: true,
			laterDay: null,
		});
		assert.equal(notice(OPEN), "ready");
	});
});

test("the opening timer takes the coming-soon note away and asks for nothing", () => {
	withStore(() => {
		assert.equal(notice(BEFORE), "soon");
		assert.equal(notice(OPEN, { fromTimer: true }), null);
		assert.equal(notice(OPEN + 1, { fromTimer: true }), null);
		assert.equal(notice(at("2026-12-20T03:00:00Z"), { fromTimer: true }), null);
		assert.equal(notice(OPEN, { fromTimer: true, here: true }), null);
		assert.equal(notice(OPEN, { fromTimer: true, signedIn: false }), null);
	});
});

function evaluate(
	now: number,
	pathname: string,
	over: { signedIn?: boolean; fromTimer?: boolean } = {},
) {
	return evaluateRecap({
		phase: reviewWindow(now),
		now,
		pathname,
		signedIn: true,
		fromTimer: false,
		...over,
	});
}

test("the timer on the recap page records the visit, so no ready note follows", () => {
	withStore(() => {
		assert.equal(evaluate(BEFORE, "/2026-recap"), null);
		assert.equal(readRecapStored().opened, false);
		assert.equal(evaluate(OPEN, "/2026-recap", { fromTimer: true }), null);
		assert.equal(readRecapStored().opened, true);
		assert.equal(evaluate(OPEN + 5000, "/songs"), null);
		assert.equal(evaluate(at("2026-12-02T03:00:00Z"), "/zh/songs"), null);
	});
});

test("the timer on another page records nothing and only removes the coming-soon note", () => {
	withStore((store) => {
		assert.equal(evaluate(BEFORE, "/songs"), "soon");
		assert.equal(evaluate(OPEN, "/songs", { fromTimer: true }), null);
		assert.equal(evaluate(OPEN, "/zh/songs", { fromTimer: true }), null);
		assert.equal(readRecapStored().opened, false);
		assert.equal(store.size, 0);
		assert.equal(evaluate(OPEN + 5000, "/songs"), "ready");
	});
});

test("the timer records the visit only for a signed-in player and only once the window is linked", () => {
	withStore(() => {
		evaluate(OPEN, "/2026-recap", { fromTimer: true, signedIn: false });
		assert.equal(readRecapStored().opened, false);
		evaluate(BEFORE, "/2026-recap", { fromTimer: true });
		assert.equal(readRecapStored().opened, false);
		assert.equal(evaluate(OPEN, "/ja/2026-recap", { fromTimer: true }), null);
		assert.equal(readRecapStored().opened, true);
	});
});

test("the next navigation or reload after the timer starts the ready note", () => {
	withStore(() => {
		assert.equal(notice(OPEN, { fromTimer: true }), null);
		assert.equal(notice(OPEN + 2000), "ready");
	});
});

test("a timer that fires a little early still shows the coming-soon note", () => {
	withStore(() => {
		assert.equal(notice(BEFORE, { fromTimer: true }), "soon");
		dismissSoon();
		assert.equal(notice(BEFORE, { fromTimer: true }), null);
	});
});

test("a visit during the countdown does not mark the recap opened", () => {
	withStore(() => {
		visitRecap(reviewWindow(BEFORE));
		assert.equal(readRecapStored().opened, false);
		assert.equal(notice(OPEN), "ready");
		visitRecap(reviewWindow(OPEN));
		assert.equal(readRecapStored().opened, true);
		assert.equal(notice(OPEN), null);
	});
});

test("a visit counts while the link is up in January and not once it is down", () => {
	withStore(() => {
		visitRecap(reviewWindow(at("2027-01-15T00:00:00Z")));
		assert.equal(readRecapStored().opened, true);
	});
	withStore(() => {
		visitRecap(reviewWindow(at("2027-02-01T00:00:00+08:00")));
		assert.equal(readRecapStored().opened, false);
	});
});

test("the old seen value written by the earlier version is ignored", () => {
	withStore((store) => {
		store.set("phi-recap-seen", "2026");
		assert.equal(readRecapStored().opened, false);
		assert.equal(notice(OPEN), "ready");
	});
});

test("the ready note shows to a player who has not opened the recap", () => {
	withStore(() => {
		assert.equal(notice(OPEN), "ready");
		assert.equal(notice(at("2026-12-20T03:00:00Z")), "ready");
		assert.equal(notice(at("2027-01-05T03:00:00Z")), "ready");
		assert.equal(notice(OPEN, { signedIn: false }), null);
		assert.equal(notice(OPEN, { here: true }), null);
	});
});

test("opening the recap ends the ready note for good", () => {
	withStore(() => {
		markRecapOpened();
		assert.equal(notice(OPEN), null);
		assert.equal(notice(at("2026-12-20T03:00:00Z")), null);
		postponeReady(OPEN);
		assert.equal(notice(at("2026-12-20T03:00:00Z")), null);
	});
});

test("Later hides the ready note until the next China day, then it returns", () => {
	withStore(() => {
		const pressed = at("2026-12-01T01:00:00Z");
		postponeReady(pressed);
		assert.equal(notice(pressed), null);
		assert.equal(notice(at("2026-12-01T15:59:59.999Z")), null);
		assert.equal(notice(at("2026-12-01T16:00:00.000Z")), "ready");
		assert.equal(notice(at("2026-12-03T09:00:00Z")), "ready");
	});
});

test("Later counts the China day, not the UTC day", () => {
	withStore(() => {
		postponeReady(at("2026-12-01T20:00:00Z"));
		assert.equal(notice(at("2026-12-02T01:00:00Z")), null);
		assert.equal(notice(at("2026-12-02T15:59:59.999Z")), null);
		assert.equal(notice(at("2026-12-02T16:00:00.000Z")), "ready");
	});
});

test("Later repeats every day until the recap is opened", () => {
	withStore(() => {
		for (const day of ["01", "02", "03", "04"]) {
			const morning = at(`2026-12-${day}T02:00:00Z`);
			assert.equal(notice(morning), "ready", day);
			postponeReady(morning);
			assert.equal(notice(morning), null, day);
		}
		markRecapOpened();
		assert.equal(notice(at("2026-12-05T02:00:00Z")), null);
	});
});

test("a stored day that is not today never hides the note", () => {
	withStore((store) => {
		store.set("phi-recap-later", "2026-12-09");
		assert.equal(notice(at("2026-12-02T02:00:00Z")), "ready");
		store.set("phi-recap-later", "soon");
		assert.equal(notice(at("2026-12-02T02:00:00Z")), "ready");
	});
});

test("once the link comes down on 1 February nothing shows", () => {
	withStore(() => {
		const gone = at("2027-02-01T00:00:00+08:00");
		assert.equal(reviewWindow(gone), "unlinked");
		assert.equal(notice(gone), null);
		assert.equal(notice(gone - 1), "ready");
	});
});

test("a closed answer is never kept, a real answer is kept either way", () => {
	assert.equal(cacheableAnswer({ ready: false, closed: true }), false);
	assert.equal(cacheableAnswer({ ready: false, closed: false }), true);
	assert.equal(cacheableAnswer({ ready: true, closed: false }), true);
});

test("an answer is read from the body, and an unclear body is not ready", () => {
	assert.deepEqual(recapAnswer({ ready: true }), {
		ready: true,
		closed: false,
	});
	assert.deepEqual(recapAnswer({ ready: false }), {
		ready: false,
		closed: false,
	});
	assert.deepEqual(recapAnswer({ ready: false, closed: true }), {
		ready: false,
		closed: true,
	});
	assert.deepEqual(recapAnswer({ ready: true, closed: true }), {
		ready: false,
		closed: true,
	});
	for (const body of [null, undefined, "ready", 1, [], {}, { ready: "yes" }])
		assert.deepEqual(recapAnswer(body), { ready: false, closed: false });
});

test("the timer waits for the opening and then is not armed again", () => {
	assert.equal(opensIn("soon", REVIEW_OPENS_AT - 5000), 5000);
	assert.equal(opensIn("soon", REVIEW_OPENS_AT - 1), 1);
	assert.equal(opensIn("open", OPEN), null);
	assert.equal(opensIn("complete", OPEN), null);
	assert.equal(opensIn("unlinked", OPEN), null);
	assert.equal(
		opensIn("soon", REVIEW_OPENS_AT - 400 * 86_400_000),
		2 ** 31 - 1,
	);
});

test("only the recap page itself, in any language, counts as being on the recap", () => {
	assert.equal(onRecapPage("/2026-recap"), true);
	assert.equal(onRecapPage("/zh/2026-recap"), true);
	assert.equal(onRecapPage("/ja/2026-recap"), true);
	assert.equal(onRecapPage("/"), false);
	assert.equal(onRecapPage("/songs"), false);
	assert.equal(onRecapPage("/2025-recap"), false);
});

test("signing out forgets every key, so the next account starts clean", () => {
	withStore((store) => {
		store.set("phi-recap-seen", "2026");
		cacheReady("2026-12-01", true);
		markRecapOpened();
		dismissSoon();
		postponeReady(OPEN);
		assert.equal(store.size, 5);
		forgetRecapNote();
		assert.equal(store.size, 0);
		assert.deepEqual(readRecapStored(), {
			opened: false,
			soonDismissed: false,
			laterDay: null,
		});
		assert.equal(cachedReady("2026-12-01"), undefined);
		assert.equal(notice(BEFORE), "soon");
		assert.equal(notice(OPEN), "ready");
	});
});

test("blocked storage reads as nothing kept, holds a dismissal for the page and never throws", () => {
	const g = globalThis as { window?: unknown };
	const before = g.window;
	const denied = () => {
		throw new Error("denied");
	};
	g.window = {
		localStorage: { getItem: denied, setItem: denied, removeItem: denied },
	};
	forgetRecapNote();
	try {
		assert.deepEqual(readRecapStored(), {
			opened: false,
			soonDismissed: false,
			laterDay: null,
		});
		assert.equal(cachedReady("2026-12-01"), undefined);
		assert.doesNotThrow(() => cacheReady("2026-12-01", true));
		dismissSoon();
		postponeReady(OPEN);
		markRecapOpened();
		assert.deepEqual(readRecapStored(), {
			opened: true,
			soonDismissed: true,
			laterDay: "2026-12-01",
		});
		assert.doesNotThrow(forgetRecapNote);
		assert.equal(readRecapStored().opened, false);
	} finally {
		g.window = before;
	}
});
