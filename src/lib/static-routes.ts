import { REFRESH_COOKIE, refreshToken } from "@/lib/asset-refresh";
import { DARE_PARAM } from "@/lib/dare";

const SESSION_COOKIE =
	/^(?:__Secure-|__Host-)?authjs\.session-token(?:\.\d+)?$/;
const SAFE_SEG = /^[A-Za-z0-9._-]{1,64}$/;
const INT_PARAM = /^\d{1,3}$/;

export type FilesStaticQuery = {
	view?: string;
	v?: string;
	chapter?: string;
	lang?: string;
	section?: string;
	thread?: string;
	community?: string;
	tab?: string;
	kind?: string;
	p?: string;
};

function safeSeg(v: string | null): string | undefined {
	if (!v) return undefined;
	if (v === "." || v === ".." || v === "_") return undefined;
	return SAFE_SEG.test(v) ? v : undefined;
}

function unseg(v: string | undefined): string | undefined {
	return v && v !== "_" ? v : undefined;
}

function hasSessionCookie(cookies: Iterable<string>): boolean {
	for (const name of cookies) if (SESSION_COOKIE.test(name)) return true;
	return false;
}

function hasRefresh(cookies: ReadonlyMap<string, string>): boolean {
	return Boolean(refreshToken(cookies.get(REFRESH_COOKIE)));
}

function ownSearchKeys(search: URLSearchParams): string[] {
	const keys: string[] = [];
	for (const key of search.keys()) {
		if (key !== "_rsc") keys.push(key);
	}
	return keys;
}

export function encodeFilesStatic(
	search: URLSearchParams,
): string[] | undefined {
	const keys = ownSearchKeys(search);
	if (keys.includes("q")) return undefined;
	const view = search.get("view") ?? "files";
	if (view === "files") {
		return keys.every((k) => k === "view") ? [] : undefined;
	}
	if (view === "c9s6") {
		return keys.every((k) => k === "view") ? ["c9s6"] : undefined;
	}
	if (view === "pv") {
		if (!keys.every((k) => k === "view" || k === "v")) return undefined;
		const v = search.get("v");
		if (!v) return ["pv"];
		const clean = safeSeg(v);
		return clean ? ["pv", clean] : undefined;
	}
	if (view === "collection") {
		if (!keys.every((k) => k === "view" || k === "chapter" || k === "lang"))
			return undefined;
		const chapter = search.get("chapter");
		const lang = search.get("lang");
		if (!chapter && !lang) return ["collection"];
		const c = chapter ? safeSeg(chapter) : "_";
		const l = lang ? safeSeg(lang) : "_";
		return c && l ? ["collection", c, l] : undefined;
	}
	if (view === "texts") {
		if (!keys.every((k) => k === "view" || k === "section" || k === "lang"))
			return undefined;
		const section = search.get("section");
		const lang = search.get("lang");
		if (!section && !lang) return ["texts"];
		const s = section ? safeSeg(section) : "_";
		const l = lang ? safeSeg(lang) : "_";
		return s && l ? ["texts", s, l] : undefined;
	}
	if (view === "timeline") {
		const allowed = new Set([
			"view",
			"tab",
			"kind",
			"p",
			"thread",
			"community",
		]);
		if (!keys.every((k) => allowed.has(k))) return undefined;
		const tab = search.get("tab");
		const kind = search.get("kind");
		const p = search.get("p");
		const thread = search.get("thread");
		const community = search.get("community");
		if (!tab && !kind && !p && !thread && !community) return ["timeline"];
		if (community && community !== "1") return undefined;
		const segs = [
			tab ? safeSeg(tab) : "_",
			kind ? safeSeg(kind) : "_",
			p ? safeSeg(p) : "_",
			thread ? safeSeg(thread) : "_",
			community || "_",
		];
		return segs.every((s): s is string => Boolean(s))
			? ["timeline", ...segs]
			: undefined;
	}
	return undefined;
}

export function decodeFilesStatic(
	slug: string[] | undefined,
): FilesStaticQuery | undefined {
	if (!slug || slug.length === 0) return {};
	const [head, ...rest] = slug;
	if (head === "c9s6" && rest.length === 0) return { view: "c9s6" };
	if (head === "pv") {
		if (rest.length === 0) return { view: "pv" };
		if (rest.length === 1) return { view: "pv", v: rest[0] };
		return undefined;
	}
	if (head === "collection") {
		if (rest.length === 0) return { view: "collection" };
		if (rest.length === 2) {
			return {
				view: "collection",
				chapter: unseg(rest[0]),
				lang: unseg(rest[1]),
			};
		}
		return undefined;
	}
	if (head === "texts") {
		if (rest.length === 0) return { view: "texts" };
		if (rest.length === 2) {
			return {
				view: "texts",
				section: unseg(rest[0]),
				lang: unseg(rest[1]),
			};
		}
		return undefined;
	}
	if (head === "timeline") {
		if (rest.length === 0) return { view: "timeline" };
		if (rest.length === 5) {
			return {
				view: "timeline",
				tab: unseg(rest[0]),
				kind: unseg(rest[1]),
				p: unseg(rest[2]),
				thread: unseg(rest[3]),
				community: unseg(rest[4]),
			};
		}
		return undefined;
	}
	return undefined;
}

/** Picks an internal static/ISR or dynamic-bypass target path for public pages without changing the browser URL */
export function publicRouteRewrite(req: {
	method: string;
	bare: string;
	search: URLSearchParams;
	cookies: ReadonlyMap<string, string>;
}): string | undefined {
	if (req.method !== "GET" && req.method !== "HEAD") return undefined;
	const { bare, search, cookies } = req;
	const refresh = hasRefresh(cookies);

	// /songs/[id]: ISR by default; only dare links (?d=) or Refresh-files visitors need dynamic SSR
	if (bare.startsWith("/songs/") && !bare.includes("/", "/songs/".length)) {
		if (search.has(DARE_PARAM) || refresh) {
			return `/songs-live/${bare.slice("/songs/".length)}`;
		}
		return undefined;
	}

	// /tiers?l=<level>: rewrite clean level selection to ISR path
	if (bare === "/tiers") {
		const level = search.get("l");
		if (level && INT_PARAM.test(level)) {
			return `/tiers-level/${level}`;
		}
		return undefined;
	}

	// /versions: signed-out default view hits ISR; signed-in or custom ?from=&to= stays dynamic
	if (bare === "/versions") {
		const keys = ownSearchKeys(search);
		if (keys.length === 0 && !hasSessionCookie(cookies.keys())) {
			return "/versions-public";
		}
		return undefined;
	}

	// /files: clean public views (without ?q= or Refresh-files cookie) hit ISR
	if (bare === "/files" && !refresh) {
		const segs = encodeFilesStatic(search);
		if (segs) {
			return segs.length ? `/files-static/${segs.join("/")}` : "/files-static";
		}
		return undefined;
	}

	// /guess: signed-out daily landing hits 60s ISR; signed-in or practice stays dynamic
	if (bare === "/guess" && !hasSessionCookie(cookies.keys())) {
		const keys = ownSearchKeys(search);
		if (keys.length === 0) return "/guess-daily/jacket";
		if (
			keys.length === 1 &&
			keys[0] === "ear" &&
			search.get("ear") === "daily"
		) {
			return "/guess-daily/ear";
		}
	}

	return undefined;
}
