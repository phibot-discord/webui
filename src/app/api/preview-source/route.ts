import {
	hasRefreshCookie,
	objectUrls,
	publicObjectUrls,
} from "@/server/asset-links";
import { chartCatalog } from "@/server/charts";
import { unknownQueryRedirect } from "@/server/clean-query";
import { codeError, localizedRetryAfter } from "@/server/i18n-http";
import { loadIllLevels } from "@/server/ill-levels";
import { previewItem } from "@/server/preview-source";
import { clientIp, rateLimitBy } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

const PUBLIC_CACHE =
	"public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";

export async function GET(request: Request) {
	const junk = unknownQueryRedirect(request, ["id", "rank"]);
	if (junk) return junk;
	const limited = rateLimitBy(`preview:${clientIp(request.headers)}`, 60);
	if (!limited.ok) return localizedRetryAfter(limited.retryAfter, "rate_limit");
	const params = new URL(request.url).searchParams;
	const id = params.get("id") ?? "";
	const rank = params.get("rank") ?? "";
	if (!id || id.length > 200) return codeError(400, "bad_request");
	const personal = hasRefreshCookie(request.headers);
	const [{ list }, perLevel, links] = await Promise.all([
		chartCatalog(),
		loadIllLevels().catch(() => new Map<string, string[]>()),
		personal ? objectUrls() : publicObjectUrls(),
	]);
	const item = previewItem(list, perLevel, links, id, rank);
	if (!item) return codeError(404, "not_found");
	return Response.json(item, {
		headers: {
			"Cache-Control": personal ? "private, max-age=300" : PUBLIC_CACHE,
		},
	});
}
