import assert from "node:assert/strict";
import test from "node:test";
import {
	canReuseCachedSession,
	needsSessionLoad,
	SESSION_CACHE_TTL_MS,
	SIGNED_OUT,
} from "./header-session";

test("the header loads the session on its first mount", () => {
	assert.equal(needsSessionLoad(null, "/zh", false), true);
});

test("a later page reloads it only after a sign-in or sign-out marked it stale", () => {
	assert.equal(needsSessionLoad("/zh/me", "/zh", false), false);
	assert.equal(needsSessionLoad("/zh/me", "/zh", true), true);
	assert.equal(needsSessionLoad("/zh", "/zh", true), false);
});

test("cached header session reuses within TTL except when stale or signed-out on /me or /account", () => {
	const now = 1_000_000;
	const signedIn = { signedIn: true, name: "Yue", image: null };
	assert.equal(
		canReuseCachedSession(
			{ session: SIGNED_OUT, at: now - 10_000 },
			"/songs",
			false,
			now,
		),
		true,
	);
	assert.equal(
		canReuseCachedSession(
			{ session: SIGNED_OUT, at: now - SESSION_CACHE_TTL_MS - 1 },
			"/songs",
			false,
			now,
		),
		false,
	);
	assert.equal(
		canReuseCachedSession(
			{ session: signedIn, at: now - 10_000 },
			"/songs",
			true,
			now,
		),
		false,
	);
	assert.equal(
		canReuseCachedSession(
			{ session: SIGNED_OUT, at: now - 10_000 },
			"/me/b30",
			false,
			now,
		),
		false,
	);
	assert.equal(
		canReuseCachedSession(
			{ session: SIGNED_OUT, at: now - 10_000 },
			"/zh/account",
			false,
			now,
		),
		false,
	);
	assert.equal(
		canReuseCachedSession(
			{ session: signedIn, at: now - 10_000 },
			"/me/b30",
			false,
			now,
		),
		true,
	);
});
