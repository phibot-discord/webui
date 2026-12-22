import assert from "node:assert/strict";
import test from "node:test";
import {
	AppRouterContext,
	type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CatalogProvider } from "@/i18n/catalog-context";
import type { Locale } from "@/i18n/config";
import { ja } from "@/i18n/ja-messages";
import { type ClientMessages, en } from "@/i18n/messages";
import { zh } from "@/i18n/zh-messages";
import { clampFill, InlineConfirm, resolveAnchor } from "./InlineConfirm";
import { UnbindButton } from "./UnbindButton";

const FAKE_ROUTER: AppRouterInstance = {
	bfcacheId: "test",
	back: () => {},
	forward: () => {},
	refresh: () => {},
	push: () => {},
	replace: () => {},
	prefetch: () => {},
};

function renderWithLocale(
	locale: Locale,
	messages: ClientMessages,
	node: ReturnType<typeof createElement>,
): string {
	const providerProps: ComponentProps<typeof CatalogProvider> = {
		locale,
		messages,
		setLocale: () => {},
		children: node,
	};
	return renderToStaticMarkup(
		createElement(
			AppRouterContext.Provider,
			{ value: FAKE_ROUTER },
			createElement(CatalogProvider, providerProps),
		),
	);
}

test("clampFill bounds fill progress to [0, 1]", () => {
	assert.equal(clampFill(-0.5), 0);
	assert.equal(clampFill(0), 0);
	assert.equal(clampFill(0.42), 0.42);
	assert.equal(clampFill(1), 1);
	assert.equal(clampFill(2.5), 1);
	assert.equal(clampFill(Number.NaN), 0);
	assert.equal(clampFill(Number.POSITIVE_INFINITY), 0);
});

test("resolveAnchor detects start, end, and center anchoring in LTR and RTL", () => {
	assert.equal(
		resolveAnchor({ left: 100, right: 200 }, { left: 100, right: 320 }, false),
		"start",
	);
	assert.equal(
		resolveAnchor({ left: 100, right: 200 }, { left: 100, right: 320 }, true),
		"end",
	);
	assert.equal(
		resolveAnchor({ left: 200, right: 300 }, { left: 80, right: 300 }, false),
		"end",
	);
	assert.equal(
		resolveAnchor({ left: 200, right: 300 }, { left: 80, right: 300 }, true),
		"start",
	);
	assert.equal(
		resolveAnchor({ left: 150, right: 250 }, { left: 100, right: 300 }, false),
		"center",
	);
	assert.equal(
		resolveAnchor({ left: 100, right: 200 }, { left: 100, right: 200 }, false),
		undefined,
	);
});

test("InlineConfirm renders rest trigger, live region, and attributes cleanly", () => {
	const html = renderToStaticMarkup(
		createElement(InlineConfirm, {
			label: "Unbind Phira",
			size: "sm",
			tone: "destructive",
			fullWidth: true,
			isDisabled: true,
		}),
	);
	assert.match(html, /class="ic"/);
	assert.match(html, /data-size="sm"/);
	assert.match(html, /data-tone="destructive"/);
	assert.match(html, /data-stage-state="rest"/);
	assert.match(html, /data-full-width="true"/);
	assert.match(html, /data-disabled="true"/);
	assert.match(html, /Unbind Phira/);
	assert.match(html, /aria-live="polite"/);
	assert.match(html, /disabled=""/);
});

test("InlineConfirm supports omitting the icon with icon={null}", () => {
	const withIcon = renderToStaticMarkup(
		createElement(InlineConfirm, { label: "Remove" }),
	);
	const withoutIcon = renderToStaticMarkup(
		createElement(InlineConfirm, { label: "Remove", icon: null }),
	);
	assert.match(withIcon, /<svg/);
	assert.doesNotMatch(withoutIcon, /<svg/);
	assert.match(withoutIcon, /ic-trigger is-plain/);
});

test("UnbindButton uses InlineConfirm across all scopes, layouts, and locales", () => {
	const cases = [
		{
			locale: "en" as const,
			messages: en,
			props: { scope: "phira" as const, inline: true },
			expected: en.phiraAccount.unbind,
			fullWidth: true,
			size: "md",
		},
		{
			locale: "zh" as const,
			messages: zh,
			props: { scope: "phira" as const, small: true },
			expected: zh.phiraAccount.unbind,
			fullWidth: false,
			size: "sm",
		},
		{
			locale: "ja" as const,
			messages: ja,
			props: { manual: true, inline: true },
			expected: ja.manual.clear,
			fullWidth: true,
			size: "md",
		},
		{
			locale: "en" as const,
			messages: en,
			props: { small: true },
			expected: en.bind.unbind,
			fullWidth: false,
			size: "sm",
		},
		{
			locale: "zh" as const,
			messages: zh,
			props: {},
			expected: zh.bind.unbind,
			fullWidth: false,
			size: "md",
		},
	];

	for (const c of cases) {
		const html = renderWithLocale(
			c.locale,
			c.messages,
			createElement(UnbindButton, c.props),
		);
		assert.match(html, new RegExp(c.expected));
		assert.match(html, new RegExp(`data-size="${c.size}"`));
		assert.match(html, /data-tone="destructive"/);
		if (c.fullWidth) {
			assert.match(html, /data-full-width="true"/);
			assert.match(html, /class="menu-item"/);
			assert.match(html, /menu-ic-danger/);
		} else {
			assert.doesNotMatch(html, /data-full-width="true"/);
			assert.match(html, /class="unbind-wrap"/);
		}
		assert.doesNotMatch(html, /menu-confirm/);
		assert.doesNotMatch(html, /tool-pop/);
		assert.equal(
			html.includes(c.messages.phiraAccount.unbindWarning),
			c.props.scope === "phira" && c.fullWidth,
		);
	}
});
