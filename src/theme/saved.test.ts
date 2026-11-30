import assert from "node:assert/strict";
import test from "node:test";
import { savedTheme } from "./saved";

function withBrowser<T>(
	cookie: string,
	storage: Record<string, string> | "blocked",
	body: () => T,
): T {
	const host = globalThis as Record<string, unknown>;
	const before = { window: host.window, document: host.document };
	host.document = { cookie };
	host.window = {
		get localStorage() {
			if (storage === "blocked") throw new Error("denied");
			return { getItem: (key: string) => storage[key] ?? null };
		},
	};
	try {
		return body();
	} finally {
		host.window = before.window;
		host.document = before.document;
	}
}

test("savedTheme prefers localStorage, then the old cookie", () => {
	assert.equal(
		withBrowser("phi-theme=dark", { "phi-theme": "light" }, savedTheme),
		"light",
	);
	assert.equal(withBrowser("phi-theme=dark", {}, savedTheme), "dark");
	assert.equal(withBrowser("", { "phi-theme": "blue" }, savedTheme), null);
	assert.equal(withBrowser("", {}, savedTheme), null);
});

test("savedTheme falls back to the cookie when storage is blocked", () => {
	assert.equal(withBrowser("phi-theme=dark", "blocked", savedTheme), "dark");
	assert.equal(withBrowser("", "blocked", savedTheme), null);
});
