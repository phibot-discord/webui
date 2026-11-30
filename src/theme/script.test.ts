import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { themeFromCookie } from "./config";
import { THEME_SCRIPT } from "./script";

type Storage = Record<string, string> | "blocked";

function run(cookie: string, storage?: Storage) {
	const attributes: Record<string, string> = {};
	const style: { colorScheme?: string } = {};
	const document = {
		cookie,
		documentElement: {
			style,
			setAttribute(name: string, value: string) {
				attributes[name] = String(value);
			},
		},
	};
	const context: Record<string, unknown> = { document };
	if (storage === "blocked") {
		Object.defineProperty(context, "localStorage", {
			get() {
				throw new Error("denied");
			},
		});
	} else if (storage) {
		context.localStorage = { getItem: (key: string) => storage[key] ?? null };
	}
	vm.runInNewContext(THEME_SCRIPT, context);
	return { attributes, colorScheme: style.colorScheme };
}

test("the script applies a saved light or dark theme", () => {
	assert.deepEqual(run("phi-theme=dark"), {
		attributes: { "data-theme": "dark" },
		colorScheme: "dark",
	});
	assert.deepEqual(run("a=1; phi-theme=light; b=2"), {
		attributes: { "data-theme": "light" },
		colorScheme: "light",
	});
});

test("the script leaves the page alone without a valid theme", () => {
	for (const cookie of ["", "phi-theme=blue", "xphi-theme=dark"]) {
		assert.deepEqual(run(cookie), {
			attributes: {},
			colorScheme: undefined,
		});
	}
});

test("the script applies a theme from localStorage", () => {
	assert.deepEqual(run("", { "phi-theme": "dark" }), {
		attributes: { "data-theme": "dark" },
		colorScheme: "dark",
	});
	assert.deepEqual(run("", { "phi-theme": "light" }), {
		attributes: { "data-theme": "light" },
		colorScheme: "light",
	});
});

test("the script ignores an invalid localStorage value", () => {
	assert.deepEqual(run("", { "phi-theme": "blue" }), {
		attributes: {},
		colorScheme: undefined,
	});
	assert.deepEqual(run("phi-theme=light", { "phi-theme": "blue" }), {
		attributes: { "data-theme": "light" },
		colorScheme: "light",
	});
});

test("the script falls back to the old cookie when localStorage is empty", () => {
	assert.deepEqual(run("phi-theme=dark", {}), {
		attributes: { "data-theme": "dark" },
		colorScheme: "dark",
	});
});

test("localStorage wins over the old cookie", () => {
	assert.deepEqual(run("phi-theme=dark", { "phi-theme": "light" }), {
		attributes: { "data-theme": "light" },
		colorScheme: "light",
	});
});

test("the script survives blocked storage", () => {
	assert.deepEqual(run("", "blocked"), {
		attributes: {},
		colorScheme: undefined,
	});
	assert.deepEqual(run("phi-theme=dark", "blocked"), {
		attributes: { "data-theme": "dark" },
		colorScheme: "dark",
	});
});

test("the script survives a getItem that throws", () => {
	const attributes: Record<string, string> = {};
	const document = {
		cookie: "",
		documentElement: {
			style: {},
			setAttribute(name: string, value: string) {
				attributes[name] = value;
			},
		},
	};
	const localStorage = {
		getItem() {
			throw new Error("denied");
		},
	};
	vm.runInNewContext(THEME_SCRIPT, { document, localStorage });
	assert.deepEqual(attributes, {});
});

test("themeFromCookie reads only a valid phi-theme", () => {
	assert.equal(themeFromCookie("phi-theme=dark"), "dark");
	assert.equal(themeFromCookie("a=1; phi-theme=light; b=2"), "light");
	assert.equal(themeFromCookie(""), null);
	assert.equal(themeFromCookie("phi-theme=blue"), null);
	assert.equal(themeFromCookie("xphi-theme=dark"), null);
});
