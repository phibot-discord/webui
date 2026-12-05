import type { Locale } from "@/i18n/config";
import { localePath, pathLocale, stripLocale } from "@/lib/locale-path";
import {
	isPhiraCommunityKind,
	PHIRA_COMMUNITY_KINDS,
} from "@/lib/phira-community";
import { recapYear } from "@/lib/review-window";
import { type CardKind, isCardKind } from "@/server/card-kinds";

export type RouteSkeletonCopy =
	| "default"
	| "songs"
	| "tags"
	| "versions"
	| "manual"
	| "wrapped";

export type RouteSkeletonGame = "phigros" | "phira" | "community";

export type RouteSkeletonSpec =
	| {
			type: "desk";
			kind: string;
			styleParam?: string | null;
			publicOnly?: boolean;
			cardsOnly?: boolean;
			kinds?: readonly CardKind[];
			game?: RouteSkeletonGame;
	  }
	| {
			type: "page";
			className: string;
			lines: number;
			crumb?: boolean;
			copy: RouteSkeletonCopy;
	  };

export type PendingRoute = {
	path: string;
	pathname: string;
	bare: string;
	search: string;
	scroll: boolean;
	spec: RouteSkeletonSpec;
};

const NON_PAGE_PREFIX = /^\/(?:api|_next|_vercel|render)(?:\/|$)/;
const DESK_ROUTES = new Set([
	"/profile",
	"/progress",
	"/trend",
	"/simulate",
	"/targets",
]);

function trimSlash(path: string): string {
	return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

export function routeSkeletonSpec(
	rawBare: string,
	search = "",
): RouteSkeletonSpec {
	const bare = trimSlash(rawBare || "/");
	const params = search ? new URLSearchParams(search) : undefined;

	if (bare.startsWith("/me/")) {
		const sub = bare.slice("/me/".length);
		if (sub === "phira") {
			return {
				type: "page",
				className: "page-bind",
				lines: 4,
				copy: "default",
			};
		}
		if (sub.startsWith("phira/")) {
			const kind = sub.slice("phira/".length);
			if (isCardKind(kind)) {
				return {
					type: "desk",
					kind,
					styleParam: params?.get("style") ?? null,
					cardsOnly: true,
					game: "phira",
				};
			}
		}
		if (sub === "phira-community") {
			return {
				type: "page",
				className: "page-bind",
				lines: 4,
				copy: "default",
			};
		}
		if (sub.startsWith("phira-community/")) {
			const kind = sub.slice("phira-community/".length);
			if (isPhiraCommunityKind(kind)) {
				return {
					type: "desk",
					kind,
					styleParam: params?.get("style") ?? null,
					cardsOnly: true,
					kinds: PHIRA_COMMUNITY_KINDS,
					game: "community",
				};
			}
		}
		if (sub === "manual") {
			return {
				type: "page",
				className: "manual-page",
				lines: 6,
				copy: "manual",
			};
		}
		if (isCardKind(sub)) {
			return {
				type: "desk",
				kind: sub,
				styleParam: params?.get("style") ?? null,
				game: "phigros",
			};
		}
	}

	if (bare.startsWith("/p/")) {
		const parts = bare.slice("/p/".length).split("/").filter(Boolean);
		if (parts.length === 1) {
			return { type: "desk", kind: "b30", publicOnly: true };
		}
		const kind = parts[1];
		if (parts.length === 2 && kind && isCardKind(kind)) {
			return {
				type: "desk",
				kind,
				styleParam: params?.get("style") ?? null,
				publicOnly: true,
			};
		}
	}

	if (DESK_ROUTES.has(bare)) {
		return { type: "desk", kind: bare.slice(1) };
	}

	if (bare === "/tags") {
		return { type: "page", className: "tags-page", lines: 6, copy: "tags" };
	}
	if (bare === "/songs") {
		return { type: "page", className: "songs-page", lines: 6, copy: "songs" };
	}
	if (bare.startsWith("/songs/")) {
		return {
			type: "page",
			className: "song-page",
			lines: 6,
			crumb: true,
			copy: "songs",
		};
	}
	if (bare === "/files") {
		return {
			type: "page",
			className: "files-page",
			lines: 6,
			crumb: true,
			copy: "default",
		};
	}
	if (bare === "/charts") {
		return {
			type: "page",
			className: "charts-page",
			lines: 8,
			copy: "default",
		};
	}
	if (bare === "/tiers") {
		return {
			type: "page",
			className: "tiers-page",
			lines: 8,
			copy: "default",
		};
	}
	if (bare === "/versions") {
		return {
			type: "page",
			className: "versions-page",
			lines: 6,
			copy: "versions",
		};
	}
	if (bare === "/status") {
		return {
			type: "page",
			className: "status-board",
			lines: 10,
			copy: "default",
		};
	}
	if (bare === "/phira-mp") {
		return {
			type: "page",
			className: "status-board mp-board",
			lines: 8,
			copy: "default",
		};
	}
	if (bare === "/compare") {
		return {
			type: "page",
			className: "compare-page",
			lines: 6,
			copy: "default",
		};
	}
	if (bare === "/guess") {
		return {
			type: "page",
			className: "guess-page",
			lines: 6,
			copy: "default",
		};
	}
	if (bare === "/phira") {
		return {
			type: "page",
			className: "page-split",
			lines: 6,
			copy: "default",
		};
	}
	if (bare === "/score") {
		return {
			type: "page",
			className: "score-page",
			lines: 6,
			copy: "default",
		};
	}
	if (bare === "/timing") {
		return {
			type: "page",
			className: "timing-page",
			lines: 6,
			copy: "default",
		};
	}
	if (bare === "/save-guide") {
		return {
			type: "page",
			className: "page-guide",
			lines: 6,
			copy: "default",
		};
	}
	if (bare === "/privacy" || bare === "/tos") {
		return {
			type: "page",
			className: "legal-page",
			lines: 8,
			copy: "default",
		};
	}
	if (bare === "/account/tunnels") {
		return {
			type: "page",
			className: "page-save",
			lines: 4,
			copy: "default",
		};
	}
	if (
		bare === "/me" ||
		bare === "/account" ||
		bare === "/account/migrate" ||
		bare === "/account/device" ||
		bare === "/login/taptap"
	) {
		return {
			type: "page",
			className: "page-bind",
			lines: 4,
			copy: "default",
		};
	}
	if (bare.startsWith("/") && !bare.includes("/", 1)) {
		if (recapYear(bare.slice(1)) !== null) {
			return {
				type: "page",
				className: "recap-page",
				lines: 6,
				copy: "wrapped",
			};
		}
	}

	return { type: "page", className: "", lines: 6, copy: "default" };
}

export function navigationTarget(
	href: string,
	currentHref: string,
	scroll = true,
): PendingRoute | undefined {
	let url: URL;
	let current: URL;
	try {
		current = new URL(currentHref);
		url = new URL(href, current);
	} catch {
		return undefined;
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
	if (url.origin !== current.origin) return undefined;
	if (NON_PAGE_PREFIX.test(url.pathname)) return undefined;
	if (url.pathname === current.pathname && url.search === current.search) {
		return undefined;
	}
	const bare = stripLocale(url.pathname);
	if (NON_PAGE_PREFIX.test(bare)) return undefined;
	return {
		path: `${url.pathname}${url.search}${url.hash}`,
		pathname: url.pathname,
		bare,
		search: url.search,
		scroll,
		spec: routeSkeletonSpec(bare, url.search),
	};
}

export function pendingMatchesHref(
	pending: PendingRoute | undefined,
	href: string,
	locale: Locale,
): boolean {
	if (!pending) return false;
	try {
		const target = new URL(localePath(href, locale), "https://phibot.invalid");
		return (
			pathLocale(pending.pathname) === pathLocale(target.pathname) &&
			pending.bare === stripLocale(target.pathname) &&
			pending.search === target.search
		);
	} catch {
		return false;
	}
}
