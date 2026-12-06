import assert from "node:assert/strict";
import test from "node:test";
import { REFRESH_COOKIE } from "./asset-refresh";
import {
	decodeFilesStatic,
	encodeFilesStatic,
	publicRouteRewrite,
} from "./static-routes";

const NO_COOKIES = new Map<string, string>();
const SESSION = new Map([["authjs.session-token", "tok"]]);
const REFRESH = new Map([[REFRESH_COOKIE, String(Date.now())]]);

const rewrite = (
	path: string,
	cookies: ReadonlyMap<string, string> = NO_COOKIES,
	method = "GET",
) => {
	const u = new URL(path, "https://phibot.dev");
	return publicRouteRewrite({
		method,
		bare: u.pathname,
		search: u.searchParams,
		cookies,
	});
};

test("clean /files views round-trip through files-static, while ?q= and refresh stay dynamic", () => {
	const cases: [string, string[]][] = [
		["/files", []],
		["/files?view=files", []],
		["/files?view=pv", ["pv"]],
		["/files?view=pv&v=iga-main", ["pv", "iga-main"]],
		["/files?view=collection", ["collection"]],
		["/files?view=collection&chapter=c1", ["collection", "c1", "_"]],
		["/files?view=collection&chapter=c9&lang=ja", ["collection", "c9", "ja"]],
		["/files?view=texts&section=tips", ["texts", "tips", "_"]],
		["/files?view=timeline", ["timeline"]],
		[
			"/files?view=timeline&tab=setting&kind=person&p=3",
			["timeline", "setting", "person", "3", "_", "_"],
		],
		["/files?view=c9s6", ["c9s6"]],
	];
	for (const [path, want] of cases) {
		const u = new URL(path, "https://phibot.dev");
		const segs = encodeFilesStatic(u.searchParams);
		assert.deepEqual(segs, want, path);
		assert.ok(decodeFilesStatic(segs), path);
		const target = rewrite(path);
		assert.equal(
			target,
			want.length ? `/files-static/${want.join("/")}` : "/files-static",
			path,
		);
	}
	assert.equal(rewrite("/files?view=collection&q=alpa"), undefined);
	assert.equal(rewrite("/files?view=timeline&junk=1"), undefined);
	assert.equal(rewrite("/files?view=timeline", REFRESH), undefined);
	assert.equal(rewrite("/files?view=pv&v=.."), undefined);
});

test("/songs/[id] uses ISR by default and bypasses to songs-live only for ?dare= links or refresh cookie", () => {
	assert.equal(rewrite("/songs/Glaciaxion.SunsetRay.0"), undefined);
	assert.equal(rewrite("/songs/Glaciaxion.SunsetRay.0?at=12"), undefined);
	assert.equal(
		rewrite("/songs/Glaciaxion.SunsetRay.0?dare=abc"),
		"/songs-live/Glaciaxion.SunsetRay.0",
	);
	assert.equal(
		rewrite("/songs/Glaciaxion.SunsetRay.0", REFRESH),
		"/songs-live/Glaciaxion.SunsetRay.0",
	);
});

test("/tiers?l= rewrites to ISR level route, and /versions + /guess rewrite only when signed out", () => {
	assert.equal(rewrite("/tiers"), undefined);
	assert.equal(rewrite("/tiers?l=15"), "/tiers-level/15");
	assert.equal(rewrite("/tiers?l=16&t=abc"), "/tiers-level/16");
	assert.equal(rewrite("/tiers?l=bad"), undefined);

	assert.equal(rewrite("/versions"), "/versions-public");
	assert.equal(rewrite("/versions", SESSION), undefined);
	assert.equal(rewrite("/versions?from=1&to=2"), undefined);

	assert.equal(rewrite("/login/taptap"), "/login/taptap-static");
	assert.equal(rewrite("/login/taptap?next=%2Fme"), "/login/taptap-static");
	assert.equal(rewrite("/login/taptap", SESSION), undefined);

	assert.equal(rewrite("/guess"), "/guess-daily/jacket");
	assert.equal(rewrite("/guess?ear=daily"), "/guess-daily/ear");
	assert.equal(rewrite("/guess", SESSION), undefined);
	assert.equal(rewrite("/guess?p=new"), undefined);
});
