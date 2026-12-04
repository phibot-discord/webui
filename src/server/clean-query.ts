const REDIRECT_CACHE = "public, max-age=3600";
const INTERNAL = /^nxt[PI][^=&]/;

export type QueryRules = Record<string, (value: string) => boolean>;

export function junkQueryRedirect(
	request: Request,
	rules: QueryRules,
): Response | undefined {
	const url = new URL(request.url);
	const raw = url.search
		.slice(1)
		.split("&")
		.filter((part) => !INTERNAL.test(part))
		.join("&");
	if (!raw) return undefined;
	const kept = new URLSearchParams();
	for (const [name, value] of new URLSearchParams(raw)) {
		if (kept.has(name) || !Object.hasOwn(rules, name)) continue;
		if (rules[name]?.(value)) kept.append(name, value);
	}
	const clean = kept.toString();
	if (clean === raw) return undefined;
	const safePath = url.pathname.replace(/^\/+/, "/");
	return new Response(null, {
		status: 308,
		headers: {
			Location: clean ? `${safePath}?${clean}` : safePath,
			"Cache-Control": REDIRECT_CACHE,
		},
	});
}

/** Strips unknown or duplicate query keys while leaving valid free-text parameter encoding untouched */
export function unknownQueryRedirect(
	request: Request,
	allowed: readonly string[],
): Response | undefined {
	const url = new URL(request.url);
	const raw = url.search
		.slice(1)
		.split("&")
		.filter((part) => part && !INTERNAL.test(part))
		.join("&");
	if (!raw) return undefined;
	const ok = new Set(allowed);
	const seen = new Set<string>();
	const kept = new URLSearchParams();
	let dirty = false;
	for (const [name, value] of new URLSearchParams(raw)) {
		if (!ok.has(name) || seen.has(name)) {
			dirty = true;
			continue;
		}
		seen.add(name);
		kept.append(name, value);
	}
	if (!dirty) return undefined;
	const clean = kept.toString();
	const safePath = url.pathname.replace(/^\/+/, "/");
	return new Response(null, {
		status: 308,
		headers: {
			Location: clean ? `${safePath}?${clean}` : safePath,
			"Cache-Control": REDIRECT_CACHE,
		},
	});
}
