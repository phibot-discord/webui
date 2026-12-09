import {
	backgroundCatalog,
	chartCatalog,
	chartCatalogWithFools,
	songCatalog,
} from "@/server/charts";
import { junkQueryRedirect } from "@/server/clean-query";
import { etagMatches, jsonEtagResponse } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import {
	canOffloadCors,
	offloadToR2,
	r2OffloadReady,
	r2RedirectResponse,
} from "@/server/r2-offload";
import { clientIp, rateLimitBy } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

const CACHE =
	"public, max-age=300, s-maxage=43200, stale-while-revalidate=604800";
const CACHE_STALE = "public, max-age=30, stale-while-revalidate=300";

async function serveCatalog(
	request: Request,
	variant: "charts" | "fools" | "songs" | "backgrounds",
	json: string,
	rawEtag: string,
	cacheControl: string,
	allowOffload: boolean,
): Promise<Response> {
	const etag = rawEtag.slice(1, -1);
	if (etagMatches(request.headers.get("if-none-match"), etag)) {
		return jsonEtagResponse(request, json, etag, cacheControl);
	}
	if (allowOffload && canOffloadCors(request) && r2OffloadReady()) {
		const res = await offloadToR2({
			key: `_catalog/${variant}.json`,
			version: etag,
			probeHead: false,
			load: async () => ({
				body: Buffer.from(json, "utf8"),
				contentType: "application/json; charset=utf-8",
			}),
		});
		if (res.kind === "redirect") {
			return r2RedirectResponse(res.url, cacheControl, { ETag: `"${etag}"` });
		}
	}
	return jsonEtagResponse(request, json, etag, cacheControl);
}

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
		return serveCatalog(request, "backgrounds", json, etag, CACHE, true);
	}
	const variant =
		params.get("fools") === "1"
			? "fools"
			: params.get("songs") === "1"
				? "songs"
				: "charts";
	const { json, etag, aliases } = await (variant === "fools"
		? chartCatalogWithFools()
		: variant === "songs"
			? songCatalog()
			: chartCatalog());
	return serveCatalog(
		request,
		variant,
		json,
		etag,
		aliases.stale ? CACHE_STALE : CACHE,
		!aliases.stale,
	);
}
