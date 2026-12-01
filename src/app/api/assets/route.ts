import { listPublicAssets } from "@/server/assets";
import { junkQueryRedirect } from "@/server/clean-query";
import { codeError, localizedRetryAfter } from "@/server/i18n-http";
import { r2Config } from "@/server/r2";
import { clientIp, rateLimitBy } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

/** The listing is memoised for 5 min per instance; let the CDN share it too */
const LIST_CACHE =
	"public, max-age=60, s-maxage=300, stale-while-revalidate=3600";

export async function GET(request: Request) {
	const junk = junkQueryRedirect(request, {});
	if (junk) return junk;
	const limited = rateLimitBy(`assets:${clientIp(request.headers)}`, 60);
	if (!limited.ok) return localizedRetryAfter(limited.retryAfter, "rate_limit");
	const base = r2Config().publicBase;
	if (!base) {
		return codeError(503, "unavailable");
	}
	try {
		const files = await listPublicAssets();
		return Response.json(
			{ base, files },
			{ headers: { "Cache-Control": LIST_CACHE } },
		);
	} catch {
		return codeError(503, "unavailable");
	}
}
