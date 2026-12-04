import { unknownQueryRedirect } from "@/server/clean-query";
import { songHistory } from "@/server/history";
import { localizedRetryAfter } from "@/server/i18n-http";
import { phiraExtras } from "@/server/phira";
import { clientIp, rateLimitBy } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

const CACHE =
	"public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";

export async function GET(request: Request) {
	const junk = unknownQueryRedirect(request, ["id"]);
	if (junk) return junk;
	const limited = rateLimitBy(`phira-extras:${clientIp(request.headers)}`, 60);
	if (!limited.ok) return localizedRetryAfter(limited.retryAfter, "rate_limit");
	const id = new URL(request.url).searchParams.get("id") || "";
	const [levels, history] = await Promise.all([
		phiraExtras(id),
		songHistory(id).catch(() => undefined),
	]);
	return Response.json(
		{
			levels,
			...(history
				? { history: { current: history.current, eras: history.eras } }
				: {}),
		},
		{ headers: { "Cache-Control": CACHE } },
	);
}
