import assert from "node:assert/strict";
import test from "node:test";
import {
	junkQueryRedirect,
	type QueryRules,
	unknownQueryRedirect,
} from "./clean-query";

const RULES: QueryRules = {
	lang: (value) => value === "en" || value === "zh",
	v: (value) => value === "2",
};

function target(url: string, rules = RULES) {
	const res = junkQueryRedirect(
		new Request(`https://example.test${url}`),
		rules,
	);
	if (!res) return undefined;
	assert.equal(res.status, 308);
	assert.equal(res.headers.get("cache-control"), "public, max-age=3600");
	return res.headers.get("location");
}

test("a clean query, in any order, or none at all, is left alone", () => {
	for (const url of [
		"/api/x",
		"/api/x?",
		"/api/x?lang=en&v=2",
		"/api/x?v=2&lang=zh",
		"/api/x?lang=zh",
		"/api/x?v=2",
	]) {
		assert.equal(target(url), undefined, url);
	}
});

test("unknown, repeated or invalid parameters go, the rest keep their order", () => {
	const cases: [string, string][] = [
		["/api/x?lang=en&v=2&x=1", "/api/x?lang=en&v=2"],
		["/api/x?x=1&v=2&lang=zh", "/api/x?v=2&lang=zh"],
		["/api/x?lang=en&lang=en&v=2", "/api/x?lang=en&v=2"],
		["/api/x?lang=ko&lang=zh&v=2", "/api/x?lang=zh&v=2"],
		["/api/x?lang=ko&v=2", "/api/x?v=2"],
		["/api/x?lang=en&v=1", "/api/x?lang=en"],
		["/api/x?lang=EN", "/api/x"],
		["/api/x?lang=en&", "/api/x?lang=en"],
		["/api/x?&lang=en", "/api/x?lang=en"],
		["/api/x?lang", "/api/x"],
		["/api/x?lang=", "/api/x"],
		["/api/x?lang=%65n", "/api/x?lang=en"],
		["/api/x?constructor=1", "/api/x"],
		["/api/a%20b/x?_=1", "/api/a%20b/x"],
	];
	for (const [url, want] of cases) {
		assert.equal(target(url), want, url);
		assert.equal(target(want), undefined, `${want} is clean`);
	}
});

test("a route without parameters redirects any query to the bare path", () => {
	assert.equal(target("/api/assets", {}), undefined);
	assert.equal(target("/api/assets?r=1", {}), "/api/assets");
	assert.equal(target("/api/assets?r=1&r=2", {}), "/api/assets");
});

test("routing parameters the platform adds are neither judged nor kept", () => {
	assert.equal(target("/api/x?lang=en&nxtPid=home"), undefined);
	assert.equal(target("/api/x?nxtPslug=a&nxtPkind=b"), undefined);
	assert.equal(target("/api/x?lang=en&x=1&nxtPid=home"), "/api/x?lang=en");
});

test("unknownQueryRedirect preserves free-text encoding while stripping unknown or duplicate keys", () => {
	assert.equal(
		unknownQueryRedirect(
			new Request("https://example.test/api/search?q=alpa%20pen&locale=en"),
			["q", "locale"],
		),
		undefined,
	);
	const stripped = unknownQueryRedirect(
		new Request(
			"https://example.test/api/search?q=alpa%20pen&utm_source=bot&q=dup",
		),
		["q", "locale"],
	);
	assert.equal(stripped?.status, 308);
	assert.equal(stripped?.headers.get("location"), "/api/search?q=alpa+pen");
});
