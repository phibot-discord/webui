import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { NextRequest } from "next/server";
import { encode } from "next-auth/jwt";
import { config, proxy } from "./proxy";

const SECRET = "proxy-test-secret-proxy-test-secret";
process.env.AUTH_SECRET = SECRET;

const require = createRequire(import.meta.url);
const { pathToRegexp } = require("next/dist/compiled/path-to-regexp") as {
	pathToRegexp: (path: string) => RegExp;
};
const { getRedirectUrl, getRewrittenUrl, isRewrite } =
	require("next/experimental/testing/server") as {
		getRedirectUrl: (res: Response) => string | null;
		getRewrittenUrl: (res: Response) => string | null;
		isRewrite: (res: Response) => boolean;
	};

const runs = (path: string) =>
	config.matcher.some((m) => pathToRegexp(m).test(path));

const send = (
	path: string,
	method = "GET",
	headers: Record<string, string> = {},
) =>
	proxy(
		new NextRequest(new URL(path, "https://phibot.dev"), { method, headers }),
	);

const target = (url: string | null) => {
	assert.ok(url, "no target URL");
	const { pathname, search } = new URL(url);
	return pathname + search;
};

test("the proxy runs on pages, Chinese ones included", () => {
	for (const p of [
		"/",
		"/songs",
		"/files",
		"/zh",
		"/zh/songs",
		"/me/b30",
		"/en/songs",
	]) {
		assert.equal(runs(p), true, p);
	}
});

test("the proxy skips API routes, renders, build output and files", () => {
	for (const p of [
		"/api",
		"/api/og/home",
		"/render/deduction",
		"/_next/static/chunks/a.js",
		"/_vercel/insights/view",
		"/_vercel/insights/script.js",
		"/robots.txt",
		"/sitemap.xml",
		"/manifest.webmanifest",
		"/icon.svg",
		"/landing/b30-sample-480.webp",
	]) {
		assert.equal(runs(p), false, p);
	}
});

const SIGNED_IN = { cookie: "authjs.session-token=abc" };

test("a bare page is served from the English segment", async () => {
	for (const [path, want] of [
		["/songs", "/en/songs"],
		["/files?view=collection&q=alpa", "/en/files?view=collection&q=alpa"],
		["/files?view=timeline", "/en/files-static/timeline?view=timeline"],
	] as const) {
		const res = await send(path);
		assert.equal(isRewrite(res), true, path);
		assert.equal(target(getRewrittenUrl(res)), want, path);
	}
	const home = await send("/", "GET", SIGNED_IN);
	assert.equal(target(getRewrittenUrl(home)), "/en");
});

test("a Chinese or Japanese page is neither rewritten nor redirected", async () => {
	for (const [path, headers] of [
		["/zh/songs", {}],
		["/ja/tags", {}],
		["/ja", SIGNED_IN],
	] as const) {
		const res = await send(path, "GET", headers);
		assert.equal(isRewrite(res), false, path);
		assert.equal(getRedirectUrl(res), null, path);
	}
});

test("the landing without a session is served from the prerendered home page", async () => {
	for (const [path, want] of [
		["/", "/en/home"],
		["/zh", "/zh/home"],
		["/ja", "/ja/home"],
		["/?_rsc=abc", "/en/home"],
		["/?next=%2Fx", "/en/home"],
		["/?asked=1", "/en/home"],
		["/zh?next=%2Fzh%2Fme", "/zh/home"],
	] as const) {
		const res = await send(path);
		assert.equal(isRewrite(res), true, path);
		assert.equal(new URL(getRewrittenUrl(res) ?? "").pathname, want, path);
	}
	const head = await send("/", "HEAD");
	assert.equal(target(getRewrittenUrl(head)), "/en/home");
});

test("the landing with a session or a POST stays dynamic", async () => {
	const cases = [
		["/", "GET", SIGNED_IN, "/en"],
		["/", "GET", { cookie: "__Secure-authjs.session-token.0=abc" }, "/en"],
		["/", "POST", {}, "/en"],
	] as const;
	for (const [path, method, headers, want] of cases) {
		const res = await send(path, method, headers);
		assert.equal(target(getRewrittenUrl(res)), want, `${method} ${path}`);
	}
	const zh = await send("/zh?next=%2Fzh%2Fme", "GET", SIGNED_IN);
	assert.equal(isRewrite(zh), false);
});

test("clean public pages rewrite transparently to their ISR targets across locales", async () => {
	for (const [path, want] of [
		["/files", "/en/files-static"],
		["/zh/files?view=pv", "/zh/files-static/pv?view=pv"],
		["/tiers?l=15", "/en/tiers-level/15?l=15"],
		["/versions", "/en/versions-public"],
		["/login/taptap", "/en/login/taptap-static"],
		[
			"/zh/login/taptap?next=%2Fzh%2Fme",
			"/zh/login/taptap-static?next=%2Fzh%2Fme",
		],
		["/ja/guess", "/ja/guess-daily/jacket"],
		[
			"/songs/Glaciaxion.0?dare=dare1",
			"/en/songs-live/Glaciaxion.0?dare=dare1",
		],
	] as const) {
		const res = await send(path);
		assert.equal(isRewrite(res), true, path);
		assert.equal(target(getRewrittenUrl(res)), want, path);
	}
	assert.equal(
		target(getRewrittenUrl(await send("/versions", "GET", SIGNED_IN))),
		"/en/versions",
	);
	assert.equal(
		target(getRewrittenUrl(await send("/login/taptap", "GET", SIGNED_IN))),
		"/en/login/taptap",
	);
	assert.equal(
		target(getRewrittenUrl(await send("/guess", "GET", SIGNED_IN))),
		"/en/guess",
	);
});

test("locale redirects still come before the static landing", async () => {
	const zh = await send("/", "GET", { cookie: "phi-locale=zh" });
	assert.equal(target(getRedirectUrl(zh)), "/zh");
	const en = await send("/en");
	assert.equal(en.status, 308);
	assert.equal(target(getRedirectUrl(en)), "/");
});

test("an address that starts with the English segment redirects to the bare address", async () => {
	for (const [path, want] of [
		["/en/songs", "/songs"],
		["/en", "/"],
		["/en?next=%2Fme", "/?next=%2Fme"],
	] as const) {
		const res = await send(path);
		assert.equal(res.status, 308, path);
		assert.equal(target(getRedirectUrl(res)), want, path);
	}
});

test("visitors who prefer Chinese or Japanese are still sent to their prefix", async () => {
	const zh = await send("/songs", "GET", { cookie: "phi-locale=zh" });
	assert.equal(target(getRedirectUrl(zh)), "/zh/songs");
	const ja = await send("/songs", "GET", { "accept-language": "ja" });
	assert.equal(target(getRedirectUrl(ja)), "/ja/songs");
});

test("a POST to a bare page is rewritten, not redirected", async () => {
	const res = await send("/songs", "POST", { cookie: "phi-locale=zh" });
	assert.equal(getRedirectUrl(res), null);
	assert.equal(isRewrite(res), true);
	assert.equal(target(getRewrittenUrl(res)), "/en/songs");
});

const PLAIN = "authjs.session-token";
const SECURE = "__Secure-authjs.session-token";

const mint = (
	name: string,
	token: Record<string, unknown> = { sub: "u1", id: "u1" },
	{ secret = SECRET, salt = name, maxAge = 3600 } = {},
) => encode({ token, secret, salt, maxAge });

const withCookie = async (name: string, value: Promise<string> | string) => ({
	cookie: `${name}=${await value}`,
});

test("signed-out visits to /me and /account go to the landing with next", async () => {
	for (const [path, want] of [
		["/me", "/?next=%2Fme"],
		["/me/b30", "/?next=%2Fme%2Fb30"],
		["/me/b30?x=1", "/?next=%2Fme%2Fb30%3Fx%3D1"],
		["/account", "/?next=%2Faccount"],
		["/account/migrate", "/?next=%2Faccount%2Fmigrate"],
		["/zh/me", "/zh?next=%2Fzh%2Fme"],
		["/ja/account", "/ja?next=%2Fja%2Faccount"],
	] as const) {
		const res = await send(path);
		assert.equal(res.status, 307, path);
		assert.equal(target(getRedirectUrl(res)), want, path);
		assert.equal(res.headers.get("cache-control"), "private, no-store", path);
	}
});

test("a valid session cookie under either name passes /me and /account", async () => {
	for (const name of [PLAIN, SECURE]) {
		const headers = await withCookie(name, mint(name));
		const me = await send("/me/b30", "GET", headers);
		assert.equal(getRedirectUrl(me), null, name);
		assert.equal(target(getRewrittenUrl(me)), "/en/me/b30", name);
		const account = await send("/account", "GET", headers);
		assert.equal(target(getRewrittenUrl(account)), "/en/account", name);
		const zh = await send("/zh/me", "GET", headers);
		assert.equal(getRedirectUrl(zh), null, name);
		assert.equal(isRewrite(zh), false, name);
	}
});

test("the user id comes from token.id or else token.sub", async () => {
	const subOnly = await withCookie(SECURE, mint(SECURE, { sub: "u2" }));
	assert.equal(getRedirectUrl(await send("/me", "GET", subOnly)), null);
	const idOnly = await withCookie(PLAIN, mint(PLAIN, { id: "tap:abc" }));
	assert.equal(getRedirectUrl(await send("/me", "GET", idOnly)), null);
	const none = await withCookie(SECURE, mint(SECURE, { name: "x" }));
	assert.equal(
		target(getRedirectUrl(await send("/me", "GET", none))),
		"/?next=%2Fme",
	);
});

test("a garbage, wrongly signed, misnamed or expired cookie redirects", async () => {
	const cases = [
		await withCookie(SECURE, "abc"),
		await withCookie(PLAIN, "not.a.jwe.at.all"),
		await withCookie(
			SECURE,
			mint(SECURE, undefined, { secret: "x".repeat(32) }),
		),
		await withCookie(SECURE, mint(PLAIN)),
		await withCookie(PLAIN, mint(SECURE)),
		await withCookie("authjs.session", mint("authjs.session")),
		await withCookie(SECURE, mint(SECURE, undefined, { maxAge: -60 })),
	];
	for (const headers of cases) {
		const res = await send("/me/b30", "GET", headers);
		assert.equal(target(getRedirectUrl(res)), "/?next=%2Fme%2Fb30");
	}
});

test("without AUTH_SECRET every session cookie redirects", async () => {
	const headers = await withCookie(SECURE, mint(SECURE));
	delete process.env.AUTH_SECRET;
	try {
		const res = await send("/account", "GET", headers);
		assert.equal(target(getRedirectUrl(res)), "/?next=%2Faccount");
	} finally {
		process.env.AUTH_SECRET = SECRET;
	}
});

test("pages outside /me and /account never decode the session cookie", async (t) => {
	const decrypt = t.mock.method(crypto.subtle, "decrypt");
	const headers = await withCookie(SECURE, mint(SECURE));
	for (const path of [
		"/",
		"/songs",
		"/zh/songs",
		"/ja",
		"/meow",
		"/accounts",
		"/profile/me",
	]) {
		await send(path, "GET", headers);
	}
	assert.equal(decrypt.mock.callCount(), 0);
	await send("/me", "GET", headers);
	assert.ok(decrypt.mock.callCount() > 0);
});

test("scheme-relative paths like /en//evil.com never open-redirect", async () => {
	const res = await send("/en//evil.com/phish");
	assert.equal(res.status, 308);
	const loc = getRedirectUrl(res);
	assert.ok(loc);
	assert.equal(new URL(loc).origin, "https://phibot.dev");
	assert.equal(new URL(loc).pathname, "/evil.com/phish");
});
