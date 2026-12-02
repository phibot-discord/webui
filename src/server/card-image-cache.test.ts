import assert from "node:assert/strict";
import test from "node:test";
import {
	cardDownloadFilename,
	cardEtag,
	cardFilenameFromCacheKey,
	cardR2Keys,
} from "./cache";
import {
	CARD_DISPLAY,
	type CardImageCacheInput,
	cardCacheInput,
	cardCacheParts,
	cardEncodingPart,
	cardSlot,
	parseCachedHeight,
} from "./card-image-cache";
import { publicObjectUrl } from "./r2";

function sample(over: Partial<CardImageCacheInput> = {}): CardImageCacheInput {
	return {
		kind: "b30",
		userId: "user",
		saveRevision: "save-a",
		locale: "locale:zh",
		epoch: "0",
		count: "33",
		theme: "default",
		analysisFlag: "a1",
		tagFlag: "t1",
		statsFlag: "s1",
		avgFlag: "avg:all:blue",
		background: "random",
		style: "classic",
		renderVersion: "v32",
		...over,
	};
}

test("same save + language + bust epoch reuse the JPEG cache id", () => {
	const a = cardEtag(cardCacheParts(sample(), "jpeg"));
	const b = cardEtag(cardCacheParts(sample(), "jpeg"));
	assert.equal(a, b);
});

test("save, language, or cache bypass each get a new JPEG cache id", () => {
	const base = cardEtag(cardCacheParts(sample(), "jpeg"));
	assert.notEqual(
		base,
		cardEtag(cardCacheParts(sample({ saveRevision: "save-b" }), "jpeg")),
	);
	assert.notEqual(
		base,
		cardEtag(cardCacheParts(sample({ locale: "locale:en" }), "jpeg")),
	);
	assert.notEqual(
		base,
		cardEtag(cardCacheParts(sample({ epoch: "123" }), "jpeg")),
	);
});

test("a new levels revision gets a new JPEG cache id and keeps the slot version", () => {
	const a = sample({ levels: "0123456789abcdef" });
	const b = sample({ levels: "fedcba9876543210" });
	assert.notDeepEqual(cardCacheParts(a, "jpeg"), cardCacheParts(b, "jpeg"));
	assert.notEqual(
		cardEtag(cardCacheParts(a, "jpeg")),
		cardEtag(cardCacheParts(b, "jpeg")),
	);
	assert.equal(
		cardSlot(a, CARD_DISPLAY).version,
		cardSlot(b, CARD_DISPLAY).version,
	);
	assert.equal(
		cardSlot(a, CARD_DISPLAY).version,
		cardSlot(sample(), CARD_DISPLAY).version,
	);
	const parts = cardCacheParts(a, "jpeg");
	assert.equal(parts.at(-3), "lv:0123456789ab");
	assert.equal(parts.at(-2), "v32");
});

test("no levels revision keeps today's id", () => {
	const today = [
		"b30",
		"user",
		"save-a",
		"locale:zh",
		"fast",
		"0",
		"33",
		"default",
		"a1",
		"t1",
		"s1",
		"avg:all:blue",
		"random",
		"v32",
		"jpeg",
	];
	assert.deepEqual(cardCacheParts(sample(), "jpeg"), today);
	assert.deepEqual(cardCacheParts(sample({ levels: "" }), "jpeg"), today);
	assert.ok(
		!cardCacheParts(sample(), "height").some((p) => p.startsWith("lv:")),
	);
});

test("same save + language reuse the height cache id", () => {
	const a = cardEtag(cardCacheParts(sample(), "height"));
	const b = cardEtag(cardCacheParts(sample(), "height"));
	assert.equal(a, b);
	assert.notEqual(a, cardEtag(cardCacheParts(sample(), "jpeg")));
});

test("save or language each get a new height cache id", () => {
	const base = cardEtag(cardCacheParts(sample(), "height"));
	assert.notEqual(
		base,
		cardEtag(cardCacheParts(sample({ saveRevision: "save-b" }), "height")),
	);
	assert.notEqual(
		base,
		cardEtag(cardCacheParts(sample({ locale: "locale:en" }), "height")),
	);
});

test("cache bypass keeps the height id when save and language stay", () => {
	assert.equal(
		cardEtag(cardCacheParts(sample(), "height")),
		cardEtag(cardCacheParts(sample({ epoch: "123" }), "height")),
	);
});

test("enabling tags after a t0 render must not reuse the t0 etag", () => {
	const off = cardEtag(cardCacheParts(sample({ tagFlag: "t0" }), "jpeg"));
	const on = cardEtag(cardCacheParts(sample({ tagFlag: "t1" }), "jpeg"));
	assert.notEqual(on, off);
});

test("hiding the C / FC / AP counts gets a new JPEG cache id", () => {
	const shown = cardEtag(cardCacheParts(sample({ statsFlag: "s1" }), "jpeg"));
	const hidden = cardEtag(cardCacheParts(sample({ statsFlag: "s0" }), "jpeg"));
	assert.notEqual(shown, hidden);
});

test("theme or analysis changes get a new JPEG cache id", () => {
	const base = cardEtag(cardCacheParts(sample(), "jpeg"));
	assert.notEqual(
		base,
		cardEtag(cardCacheParts(sample({ theme: "dark" }), "jpeg")),
	);
	assert.notEqual(
		base,
		cardEtag(cardCacheParts(sample({ analysisFlag: "a0" }), "jpeg")),
	);
});

test("b30 avg bar setting changes get a new JPEG cache id", () => {
	const base = cardEtag(cardCacheParts(sample(), "jpeg"));
	assert.notEqual(
		base,
		cardEtag(cardCacheParts(sample({ avgFlag: "avg:none" }), "jpeg")),
	);
	assert.notEqual(
		base,
		cardEtag(cardCacheParts(sample({ avgFlag: "avg:b30:red" }), "jpeg")),
	);
	assert.notEqual(
		base,
		cardEtag(cardCacheParts(sample({ background: "Song.0" }), "jpeg")),
	);
});

test("the display WebP gets a key of its own, apart from the Discord bot's JPEG, under one version prefix", () => {
	const input = sample();
	const display = cardSlot(input, CARD_DISPLAY);
	const bot = {
		...display,
		variant: cardCacheParts(input, "jpeg").join("|"),
		format: "jpeg" as const,
	};
	const shown = cardR2Keys(display);
	const theirs = cardR2Keys(bot);
	assert.match(shown.key, /\.webp$/);
	assert.match(theirs.key, /\.jpg$/);
	assert.notEqual(shown.key, theirs.key);
	assert.equal(theirs.current, shown.current, "the stale sweep keeps both");
	assert.ok(shown.key.startsWith(shown.current));
	assert.ok(theirs.key.startsWith(shown.current));
	assert.equal(cardEncodingPart(CARD_DISPLAY), "webp80");
	assert.notEqual(
		cardEtag(cardCacheParts(input, "jpeg")),
		cardEtag(cardCacheParts(input, "webp80")),
	);
	assert.equal(
		cardCacheParts(input, "height").includes("webp80"),
		false,
		"the height id does not follow the encoding",
	);
});

test("parseCachedHeight keeps measured pixel heights", () => {
	assert.equal(parseCachedHeight(4320), 4320);
	assert.equal(parseCachedHeight("4320"), 4320);
	assert.equal(parseCachedHeight(64), undefined);
	assert.equal(parseCachedHeight("nope"), undefined);
});

test("download filename comes from the card kind in the cache key", () => {
	assert.equal(cardDownloadFilename("b30"), "b30.jpg");
	assert.equal(
		cardFilenameFromCacheKey("phi:webCard:png:x30:user:abcdef"),
		"x30.jpg",
	);
});

test("public object URL is the R2 custom domain plus key", () => {
	assert.equal(
		publicObjectUrl("web-cards/phi:webCard:png:b30:u:etag.jpg", {
			accountId: "a",
			apiToken: "t",
			bucket: "phi-web-assets",
			publicBase: "https://r2.example.test",
		}),
		"https://r2.example.test/web-cards/phi%3AwebCard%3Apng%3Ab30%3Au%3Aetag.jpg",
	);
});

test("classic style adds no key part; other styles get their own JPEG and height ids", () => {
	const classic = cardCacheParts(sample(), "jpeg");
	assert.ok(!classic.some((p) => p.startsWith("style:")));
	assert.deepEqual(classic, cardCacheParts(sample({ style: "" }), "jpeg"));
	for (const suffix of ["jpeg", "height"] as const) {
		const a = cardEtag(cardCacheParts(sample(), suffix));
		const b = cardEtag(cardCacheParts(sample({ style: "table" }), suffix));
		const c = cardEtag(cardCacheParts(sample({ style: "portrait" }), suffix));
		assert.notEqual(a, b);
		assert.notEqual(b, c);
	}
});

test("leaving P3 out of the SD adds a key part only while it is on", () => {
	const input = (sdExcludeP3?: boolean) =>
		cardCacheInput({
			kind: "b30",
			userId: "u",
			saveRevision: "s",
			locale: "en",
			epoch: "",
			count: 33,
			notes: {
				theme: "default",
				showB30Analysis: true,
				allowApiUsage: true,
				b30AvgKind: "all",
				b30AvgColor: "blue",
			},
			tagOn: true,
			statsOn: true,
			sdExcludeP3,
		});
	const parts = (v?: boolean) => cardCacheParts(input(v), "jpeg");
	// Cards cached before the option keep their key
	assert.deepEqual(parts(), parts(false));
	assert.equal(parts(true).length, parts(false).length + 1);
	assert.ok(parts(true).includes("sd:xp3:2"));
	assert.notEqual(cardEtag(parts(true)), cardEtag(parts(false)));
});

test("the avg key follows the badge mode the card draws", () => {
	const flag = (notes: {
		allowApiUsage?: boolean;
		b30AvgKind?: string;
		b30AvgColor?: "red" | "gold" | "blue" | "green";
		rankScope?: "all" | "band" | "both";
		rankBandShow?: "place" | "percent";
	}) =>
		cardCacheInput({
			kind: "b30",
			userId: "u",
			saveRevision: "s",
			locale: "en",
			epoch: "",
			count: 33,
			notes: {
				theme: "default",
				showB30Analysis: true,
				allowApiUsage: notes.allowApiUsage ?? true,
				b30AvgKind: notes.b30AvgKind ?? "all",
				b30AvgColor: notes.b30AvgColor ?? "blue",
				rankScope: notes.rankScope,
				rankBandShow: notes.rankBandShow,
			},
			tagOn: true,
			statsOn: true,
		}).avgFlag;
	assert.equal(flag({}), "avg:all:blue");
	assert.equal(flag({ b30AvgKind: "botOnly" }), "avg:all:blue");
	assert.equal(flag({ b30AvgKind: "" }), "avg:all:blue");
	assert.equal(flag({ b30AvgKind: "rank" }), "avg:rank:blue");
	assert.equal(flag({ b30AvgKind: "rank", rankScope: "all" }), "avg:rank:blue");
	assert.equal(
		flag({ b30AvgKind: "rank", rankScope: "band" }),
		"avg:rank-band:blue",
	);
	assert.equal(
		flag({ b30AvgKind: "rank", rankScope: "both" }),
		"avg:rank-both:blue",
	);
	assert.equal(flag({ b30AvgKind: "top", rankScope: "both" }), "avg:top:blue");
	assert.equal(
		flag({ b30AvgKind: "rank", rankScope: "band", rankBandShow: "place" }),
		"avg:rank-band:blue",
	);
	assert.equal(
		flag({ b30AvgKind: "rank", rankScope: "both", rankBandShow: "percent" }),
		"avg:rank-both-pct:blue",
	);
	assert.equal(
		flag({ b30AvgKind: "rank", rankScope: "all", rankBandShow: "percent" }),
		"avg:rank:blue",
	);
	// B30 average is no longer offered: a stored one draws as Average
	assert.equal(flag({ b30AvgKind: "b30", b30AvgColor: "red" }), "avg:all:red");
	assert.equal(flag({ b30AvgKind: "none" }), "avg:none:blue");
	assert.equal(flag({ allowApiUsage: false, b30AvgKind: "rank" }), "avg:none");
	// API off also hides the tag radar and live lookups, which nothing else in the key records
	assert.notEqual(
		flag({ allowApiUsage: false, b30AvgKind: "all" }),
		flag({ b30AvgKind: "none" }),
	);
});

test("a PhiBot Save card gets its own cache id, and a TapTap card keeps the one it had", () => {
	const part = cardEncodingPart(CARD_DISPLAY);
	const plain = cardEtag(cardCacheParts(sample(), part));
	assert.equal(
		cardEtag(cardCacheParts(sample({ source: undefined }), part)),
		plain,
	);
	assert.notEqual(
		cardEtag(cardCacheParts(sample({ source: "phibot" }), part)),
		plain,
	);
	assert.ok(
		cardCacheParts(sample({ source: "phibot" }), part).includes("src:phibot"),
	);
});
