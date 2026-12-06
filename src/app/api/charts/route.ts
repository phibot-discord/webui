import {
	backgroundCatalog,
	chartCatalog,
	chartCatalogWithFools,
	songCatalog,
} from "@/server/charts";
import { junkQueryRedirect } from "@/server/clean-query";
import { jsonEtagResponse } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimitBy } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

const CACHE =
	"public, max-age=300, s-maxage=43200, stale-while-revalidate=604800";
const CACHE_STALE = "public, max-age=30, stale-while-revalidate=300";

export async function GET(request: Request) {
	const junk = junkQueryRedirect(request, {
		fools: (value) => value === "1",
		songs: (value) => value === "1",
		backgrounds: (value) => value === "1",
	});
	if (junk) return junk;
	const limited = rateLimitBy(`charts:${clientIp(request.headers)}`, 60);
	if (!limited.ok) return localizedRetryAfter(limited.retryAfter, "rate_limit");
	const params = new URL(request.url).searchParams;
	if (params.get("backgrounds") === "1") {
		const { json, etag } = await backgroundCatalog();
		return jsonEtagResponse(request, json, etag.slice(1, -1), CACHE);
	}
	const { json, etag, aliases } = await (params.get("fools") === "1"
		? chartCatalogWithFools()
		: params.get("songs") === "1"
			? songCatalog()
			: chartCatalog());
	return jsonEtagResponse(
		request,
		json,
		etag.slice(1, -1),
		aliases.stale ? CACHE_STALE : CACHE,
	);
}
