import assert from "node:assert/strict";
import test from "node:test";
import {
	alphaOf,
	type Box,
	backInstead,
	boxFrame,
	cardSized,
	cornerLength,
	DURATION,
	fades,
	firstOpaque,
	intersect,
	isSongPath,
	lerpBox,
	MIN_REVERSE,
	matchTrip,
	normalizeText,
	onScreen,
	pickSource,
	reverseDuration,
	sameBox,
	type Trip,
	urlKey,
	usedRadius,
} from "./shared-element";

const card: Box = { x: 40, y: 300, w: 400, h: 120, radius: [14, 14, 14, 14] };
const hero: Box = { x: 0, y: 64, w: 1200, h: 500, radius: [0, 0, 0, 0] };

test("a box at the ends of the curve is the source and the target", () => {
	assert.deepEqual(lerpBox(card, hero, 0), card);
	assert.deepEqual(lerpBox(card, hero, 1), hero);
});

test("every edge and corner moves by the same fraction", () => {
	const mid = lerpBox(card, hero, 0.25);
	assert.equal(mid.x, 30);
	assert.equal(mid.y, 241);
	assert.equal(mid.w, 600);
	assert.equal(mid.h, 215);
	assert.deepEqual(mid.radius, [10.5, 10.5, 10.5, 10.5]);
});

test("corner lengths resolve pixels and percentages", () => {
	assert.equal(cornerLength("14px", 200), 14);
	assert.equal(cornerLength("50%", 200), 100);
	assert.equal(cornerLength("12px 20px", 200), 12);
	assert.equal(cornerLength("0px", 200), 0);
	assert.equal(cornerLength("", 200), 0);
	assert.equal(cornerLength("auto", 200), 0);
});

test("corners that do not fit are scaled down together", () => {
	assert.deepEqual(usedRadius([14, 14, 14, 14], 400, 120), [14, 14, 14, 14]);
	assert.deepEqual(
		usedRadius([100, 100, 100, 100], 400, 100),
		[50, 50, 50, 50],
	);
	assert.deepEqual(usedRadius([20, 0, 0, 20], 10, 400), [10, 0, 0, 10]);
	assert.deepEqual(usedRadius([0, 0, 0, 0], 0, 0), [0, 0, 0, 0]);
});

test("a box becomes one keyframe with a position, a size and four corners", () => {
	assert.deepEqual(
		boxFrame({ x: 1.234, y: 2, w: 3, h: 4, radius: [1, 2, 3, 4] }),
		{
			left: "1.23px",
			top: "2px",
			width: "3px",
			height: "4px",
			borderRadius: "1px 2px 3px 4px",
		},
	);
	assert.equal(boxFrame(card, "rgb(1, 2, 3)").backgroundColor, "rgb(1, 2, 3)");
});

test("rectangles intersect only when they overlap", () => {
	assert.deepEqual(
		intersect({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 }),
		{
			x: 5,
			y: 5,
			w: 5,
			h: 5,
		},
	);
	assert.equal(
		intersect({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 5, h: 5 }),
		undefined,
	);
});

test("a source must be on screen and no taller than most of the viewport", () => {
	assert.equal(onScreen({ x: 0, y: 890, w: 10, h: 20 }, 1280, 900), true);
	assert.equal(onScreen({ x: 0, y: 900, w: 10, h: 20 }, 1280, 900), false);
	assert.equal(onScreen({ x: 0, y: -40, w: 10, h: 30 }, 1280, 900), false);
	assert.equal(cardSized({ x: 0, y: 0, w: 300, h: 800 }, 900), true);
	assert.equal(cardSized({ x: 0, y: 0, w: 300, h: 820 }, 900), false);
	assert.equal(cardSized({ x: 0, y: 0, w: 0, h: 10 }, 900), false);
});

test("boxes within half a pixel are the same box", () => {
	assert.equal(sameBox(card, { ...card, x: 40.4 }), true);
	assert.equal(sameBox(card, { ...card, x: 41 }), false);
	assert.equal(sameBox(card, { ...card, radius: [14, 14, 14, 10] }), false);
	assert.equal(sameBox(undefined, card), false);
});

test("a reverse takes as long as the flight had run, within limits", () => {
	assert.equal(reverseDuration(250), 250);
	assert.equal(reverseDuration(40), MIN_REVERSE);
	assert.equal(reverseDuration(900), DURATION);
	assert.equal(reverseDuration(Number.NaN), DURATION);
	assert.equal(reverseDuration(183.4), 183);
});

test("the outgoing layer fades before the incoming one", () => {
	const f = fades(400);
	assert.deepEqual(f.from, { delay: 0, duration: 140 });
	assert.deepEqual(f.to, { delay: 60, duration: 180 });
	assert.deepEqual(f.incoming, { delay: 40, duration: 200 });
	assert.ok(f.to.delay + f.to.duration <= 400);
});

test("colour alpha is read from every syntax", () => {
	assert.equal(alphaOf("transparent"), 0);
	assert.equal(alphaOf("rgba(0, 0, 0, 0)"), 0);
	assert.equal(alphaOf("rgb(28, 28, 36)"), 1);
	assert.equal(alphaOf("rgba(28, 28, 36, 0.5)"), 0.5);
	assert.equal(alphaOf("rgb(28 28 36 / 40%)"), 0.4);
	assert.equal(alphaOf("oklch(0.2 0.01 280 / 0)"), 0);
	assert.equal(alphaOf("#16161d"), 1);
	assert.equal(
		firstOpaque(["rgba(0, 0, 0, 0)", "transparent", "rgb(1, 2, 3)"]),
		"rgb(1, 2, 3)",
	);
	assert.equal(firstOpaque(["transparent"], "black"), "black");
});

test("titles match across width, case and spacing differences", () => {
	assert.equal(normalizeText("  Glaciaxion\n  "), "glaciaxion");
	assert.equal(normalizeText("ＡＢＣ  d"), "abc d");
});

test("only a song detail path counts as a song link", () => {
	assert.equal(isSongPath("/songs/Glaciaxion-SunsetRay"), true);
	assert.equal(isSongPath("/ja/songs/Glaciaxion-SunsetRay?lv=AT"), true);
	assert.equal(isSongPath("/songs"), false);
	assert.equal(isSongPath("/songs/a/b"), false);
	assert.equal(isSongPath("/songs-live/x"), false);
});

test("a url key keeps the path and the query only", () => {
	assert.equal(urlKey("/songs?q=glac#top"), "/songs?q=glac");
	assert.equal(urlKey("http://localhost:3100/charts"), "/charts");
});

const trip: Trip = {
	list: "/songs?q=glac",
	detail: "/songs/Glaciaxion-SunsetRay",
	href: "/songs/Glaciaxion-SunsetRay",
	index: 0,
	scroll: [0, 260],
	length: 3,
};

test("history moves match a recorded trip as a return or a replay", () => {
	assert.deepEqual(matchTrip([trip], trip.detail, trip.list), {
		trip,
		back: true,
	});
	assert.deepEqual(matchTrip([trip], trip.list, trip.detail), {
		trip,
		back: false,
	});
	assert.equal(matchTrip([trip], "/charts", trip.detail), undefined);
	assert.equal(matchTrip([], trip.detail, trip.list), undefined);
});

test("the newest trip wins when two share their ends", () => {
	const older = { ...trip, index: 3 };
	assert.equal(matchTrip([trip, older], trip.detail, trip.list)?.trip, trip);
});

test("the back link goes back only to the list this page was opened from", () => {
	assert.equal(
		backInstead(
			trip,
			"/songs",
			trip.detail,
			"http://localhost:3100/songs?q=glac",
			9,
		),
		true,
	);
	assert.equal(
		backInstead(trip, "/songs", trip.detail, "http://localhost:3100/songs", 9),
		false,
	);
	assert.equal(backInstead(trip, "/songs", trip.detail, null, 3), false);
	assert.equal(backInstead(trip, "/songs", trip.detail, undefined, 3), true);
	assert.equal(backInstead(trip, "/songs", trip.detail, undefined, 4), false);
	assert.equal(
		backInstead(trip, "/songs", "/songs/Other", undefined, 3),
		false,
	);
	assert.equal(
		backInstead(undefined, "/songs", trip.detail, undefined, 3),
		false,
	);
	assert.equal(
		backInstead({ ...trip, detail: "" }, "/songs", "", undefined, 3),
		false,
	);
});

test("the back link never goes back to a page its label does not name", () => {
	const charts = { ...trip, list: "/charts" };
	assert.equal(
		backInstead(
			charts,
			"/songs",
			trip.detail,
			"http://localhost:3100/charts",
			9,
		),
		false,
	);
	assert.equal(
		backInstead(
			{ ...trip, list: "/ja/songs?q=glac" },
			"/ja/songs",
			trip.detail,
			"http://localhost:3100/ja/songs?q=glac",
			9,
		),
		true,
	);
});

type Fake = {
	name: string;
	up: Record<string, Fake | null>;
	closest(s: string): Fake | null;
};

function fake(name: string, up: Record<string, Fake | null> = {}): Fake {
	return { name, up, closest: (s) => up[s] ?? null };
}

test("the source is the marked card, else the song row, else the link", () => {
	const marked = fake("card");
	assert.equal(
		pickSource(fake("a", { "[data-shared-card]": marked }), false)?.name,
		"card",
	);
	const row = fake("tr");
	assert.equal(
		pickSource(fake("a", { "tr, li, article": row }), true)?.name,
		"tr",
	);
	const bare = fake("a");
	assert.equal(pickSource(bare, true), bare);
	assert.equal(pickSource(fake("a", { "tr, li, article": row }), false), null);
	assert.equal(
		pickSource(
			fake("a", {
				"tr, li, article": row,
				"dialog, [popover], .topbar": fake("dialog"),
			}),
			true,
		),
		null,
	);
});
