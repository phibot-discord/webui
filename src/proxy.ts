import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { LOCALE_COOKIE, negotiateLocale } from "@/i18n/config";
import {
	isEnglishSegment,
	LOCALE_HEADER,
	localePath,
	pathLocale,
	segmentPath,
	stripLocale,
} from "@/lib/locale-path";
import { servesStaticLanding } from "@/lib/static-landing";
import { publicRouteRewrite } from "@/lib/static-routes";
import { withDiscordUid } from "@/server/logger";

const SIGNED_IN_ONLY = /^\/(?:me|account)(?:\/|$)/;

async function cookieUserId(req: NextRequest): Promise<string> {
	const secret = process.env.AUTH_SECRET;
	if (!secret) return "";
	const headers = { cookie: req.headers.get("cookie") ?? "" };
	for (const secureCookie of [true, false]) {
		const token = await getToken({ req: { headers }, secret, secureCookie });
		const id = String(token?.id || token?.sub || "");
		if (id) return id;
	}
	return "";
}

function redirectTo(req: NextRequest, path: string) {
	const res = NextResponse.redirect(new URL(path, req.nextUrl));
	res.headers.set("Cache-Control", "private, no-store");
	res.headers.set("Vary", "Cookie, Accept-Language");
	return res;
}

/** Picks each page's locale from its URL; bare URLs send readers who prefer Chinese or Japanese to /zh or /ja */
export async function proxy(req: NextRequest) {
	const { pathname, search } = req.nextUrl;
	if (isEnglishSegment(pathname))
		return NextResponse.redirect(
			new URL(stripLocale(pathname) + search, req.nextUrl),
			308,
		);
	const locale = pathLocale(pathname);
	const bare = stripLocale(pathname);
	if (locale === "en" && (req.method === "GET" || req.method === "HEAD")) {
		const want = negotiateLocale(
			req.cookies.get(LOCALE_COOKIE)?.value,
			req.headers.get("accept-language"),
		);
		if (want !== "en")
			return redirectTo(req, localePath(pathname + search, want));
	}
	const pass = (to?: string) => {
		const headers = new Headers(req.headers);
		headers.set(LOCALE_HEADER, locale);
		if (!to && locale !== "en")
			return NextResponse.next({ request: { headers } });
		const url = req.nextUrl.clone();
		url.pathname = to ?? segmentPath(pathname, "en");
		return NextResponse.rewrite(url, { request: { headers } });
	};
	if (
		servesStaticLanding({
			method: req.method,
			bare,
			search: req.nextUrl.searchParams,
			cookies: req.cookies.getAll().map((c) => c.name),
		})
	)
		return pass(segmentPath("/home", locale));
	const publicTarget = publicRouteRewrite({
		method: req.method,
		bare,
		search: req.nextUrl.searchParams,
		cookies: new Map(req.cookies.getAll().map((c) => [c.name, c.value])),
	});
	if (publicTarget) return pass(segmentPath(publicTarget, locale));
	if (!SIGNED_IN_ONLY.test(bare)) return pass();
	const id = await cookieUserId(req);
	return withDiscordUid(id, () => {
		if (id) return pass();
		const next = encodeURIComponent(pathname + search);
		return redirectTo(req, `${localePath("/", locale)}?next=${next}`);
	});
}

// Not /api/*: every route checks the session itself, and running here cost an invocation ahead of the CDN
export const config = {
	matcher: ["/((?!api(?:/|$)|_next/|render(?:/|$)|.*\\.\\w+$).*)"],
};
