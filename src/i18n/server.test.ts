import assert from "node:assert/strict";
import test from "node:test";
import { localePath } from "@/lib/locale-path";
import { safeNext } from "@/lib/safe-next";
import {
	cookieLocale,
	localeHref,
	localeSetCookie,
	setRequestLocaleForTest,
	signInHref,
	signInLink,
} from "./server";

test("cookieLocale reads phi-locale from a raw Cookie header", () => {
	const h = (cookie?: string) => new Headers(cookie == null ? {} : { cookie });
	assert.equal(cookieLocale(h("a=1; phi-locale=zh; b=2")), "zh");
	assert.equal(cookieLocale(h("phi-locale=en")), "en");
	assert.equal(cookieLocale(h("phi-locale=fr")), undefined);
	assert.equal(cookieLocale(h("xphi-locale=zh")), undefined);
	assert.equal(cookieLocale(h()), undefined);
});

test("localeSetCookie matches what the page side reads back", () => {
	const value = localeSetCookie("zh");
	assert.match(value, /^phi-locale=zh;/);
	assert.match(value, /Path=\//);
	assert.match(value, /Max-Age=31536000/);
	assert.equal(
		cookieLocale(new Headers({ cookie: value.split(";")[0] ?? "" })),
		"zh",
	);
});

test("a sign-in link the visitor clicks is marked, a redirect is not", async () => {
	setRequestLocaleForTest("zh");
	try {
		assert.equal(await signInHref("/me/b30"), "/zh?next=%2Fzh%2Fme%2Fb30");
		assert.equal(
			await signInLink("/versions"),
			"/zh?next=%2Fzh%2Fversions&asked=1",
		);
	} finally {
		setRequestLocaleForTest();
	}
});

async function landing(path: string): Promise<string> {
	const next = new URL(await signInHref(path), "http://n").searchParams.get(
		"next",
	);
	return localeHref(safeNext(next));
}

test("a signed-out /me visit is sent to sign-in and comes back to the same page", async () => {
	for (const locale of ["en", "zh", "ja"] as const) {
		setRequestLocaleForTest(locale);
		try {
			const href = await signInHref("/me/manual");
			assert.equal(new URL(href, "http://n").pathname, localePath("/", locale));
			for (const path of ["/me", "/me/manual", "/me/b30", "/me/fc30"]) {
				assert.equal(await landing(path), localePath(path, locale), path);
			}
		} finally {
			setRequestLocaleForTest();
		}
	}
});

test("a /me segment that is not a card kind never leaves the site", async () => {
	setRequestLocaleForTest("zh");
	try {
		for (const kind of [
			"..//evil.example",
			"x\\y",
			"a\tb",
			"%2F%2Fevil.example",
			"/evil.example",
		]) {
			const to = await landing(`/me/${kind}`);
			assert.equal(new URL(to, "http://n").origin, "http://n", kind);
			assert.ok(!to.startsWith("//"), kind);
		}
	} finally {
		setRequestLocaleForTest();
	}
});
