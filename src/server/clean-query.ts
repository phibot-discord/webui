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
	return new Response(null, {
		status: 308,
		headers: {
			Location: clean ? `${url.pathname}?${clean}` : url.pathname,
			"Cache-Control": REDIRECT_CACHE,
		},
	});
}
