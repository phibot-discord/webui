import assert from "node:assert/strict";
import test from "node:test";
import {
	navigationTarget,
	pendingMatchesHref,
	routeSkeletonSpec,
} from "./route-skeleton";

test("routeSkeletonSpec maps card, desk, and page routes to matching skeletons", () => {
	assert.deepEqual(routeSkeletonSpec("/me/b30", "?style=portrait"), {
		type: "desk",
		kind: "b30",
		styleParam: "portrait",
		game: "phigros",
	});
	assert.deepEqual(routeSkeletonSpec("/me/phira"), {
		type: "page",
		className: "page-bind",
		lines: 4,
		copy: "default",
	});
	assert.deepEqual(routeSkeletonSpec("/me/phira/b30", "?style=table"), {
		type: "desk",
		kind: "b30",
		styleParam: "table",
		cardsOnly: true,
		game: "phira",
	});
	assert.deepEqual(routeSkeletonSpec("/me/phira-community"), {
		type: "page",
		className: "page-bind",
		lines: 4,
		copy: "default",
	});
	assert.deepEqual(
		routeSkeletonSpec("/me/phira-community/fc30", "?style=portrait"),
		{
			type: "desk",
			kind: "fc30",
			styleParam: "portrait",
			cardsOnly: true,
			kinds: ["b30", "x30", "fc30", "ap30"],
			game: "community",
		},
	);
	assert.deepEqual(routeSkeletonSpec("/p/alice/info", "?style=table"), {
		type: "desk",
		kind: "info",
		styleParam: "table",
		publicOnly: true,
	});
	assert.deepEqual(routeSkeletonSpec("/p/alice"), {
		type: "desk",
		kind: "b30",
		publicOnly: true,
	});
	assert.deepEqual(routeSkeletonSpec("/progress"), {
		type: "desk",
		kind: "progress",
	});
	assert.deepEqual(routeSkeletonSpec("/tags"), {
		type: "page",
		className: "tags-page",
		lines: 6,
		copy: "tags",
	});
	assert.deepEqual(routeSkeletonSpec("/songs/Starduster.Quree.0"), {
		type: "page",
		className: "song-page",
		lines: 6,
		crumb: true,
		copy: "songs",
	});
	assert.deepEqual(routeSkeletonSpec("/2026-recap"), {
		type: "page",
		className: "recap-page",
		lines: 6,
		copy: "wrapped",
	});
	assert.deepEqual(routeSkeletonSpec("/account/tunnels"), {
		type: "page",
		className: "page-save",
		lines: 4,
		copy: "default",
	});
});

test("navigationTarget skips external, non-page, and same-document targets", () => {
	const here = "https://phibot.dev/en/songs";
	assert.equal(
		navigationTarget("https://example.com/en/songs", here),
		undefined,
	);
	assert.equal(navigationTarget("mailto:test@example.com", here), undefined);
	assert.equal(navigationTarget("/api/me/export?format=json", here), undefined);
	assert.equal(
		navigationTarget("/_vercel/insights/script.js", here),
		undefined,
	);
	assert.equal(navigationTarget("/render/deduction", here), undefined);
	assert.equal(navigationTarget("/en/songs", here), undefined);
	assert.equal(navigationTarget("/en/songs#top", here), undefined);
});

test("navigationTarget keeps song IDs with dots and query navigations", () => {
	const here = "https://phibot.dev/zh/songs";
	const song = navigationTarget("/zh/songs/Starduster.Quree.0?lv=IN", here);
	assert.ok(song);
	assert.equal(song.bare, "/songs/Starduster.Quree.0");
	assert.equal(song.path, "/zh/songs/Starduster.Quree.0?lv=IN");
	assert.equal(song.spec.type, "page");
	assert.equal(song.spec.crumb, true);

	const guess = navigationTarget(
		"/en/guess?ear=daily",
		"https://phibot.dev/en/guess",
	);
	assert.ok(guess);
	assert.equal(guess.search, "?ear=daily");
	assert.equal(guess.spec.type, "page");
});

test("pendingMatchesHref compares localized pathname and query", () => {
	const enPending = navigationTarget(
		"/en/me/x30",
		"https://phibot.dev/en/me/b30",
	);
	assert.equal(pendingMatchesHref(enPending, "/me/x30", "en"), true);
	assert.equal(pendingMatchesHref(enPending, "/me/b30", "en"), false);
	assert.equal(pendingMatchesHref(enPending, "/me/x30", "zh"), false);

	const zhPending = navigationTarget(
		"/zh/me/x30",
		"https://phibot.dev/zh/me/b30",
	);
	assert.equal(pendingMatchesHref(zhPending, "/me/x30", "zh"), true);
	assert.equal(pendingMatchesHref(zhPending, "/me/x30", "en"), false);
});
