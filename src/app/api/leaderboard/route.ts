import { leaderboardJson, parseLeaderboardQuery } from "@/phi/lib/leaderboard";
import { chartCell } from "@/server/charts";
import { unknownQueryRedirect } from "@/server/clean-query";
import { codeError, localizedRetryAfter } from "@/server/i18n-http";
import { logger } from "@/server/logger";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { ensureSongInfo } from "@/server/song-info";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CACHE = "public, max-age=60, s-maxage=300, stale-while-revalidate=600";
const CACHE_NO_DATA = "public, max-age=60, s-maxage=300";
const BUDGET_MS = 6_000;

export async function GET(request: Request) {
	const junk = unknownQueryRedirect(request, [
		"chart",
		"level",
		"acc",
		"minRks",
		"maxRks",
	]);
	if (junk) return junk;
	const limited = rateLimit({ ip: `lb:${clientIp(request.headers)}` });
	if (!limited.ok) return localizedRetryAfter(limited.retryAfter, "rate_limit");
	try {
		await ensureSongInfo();
		const query = parseLeaderboardQuery(
			new URL(request.url).searchParams,
			(id, level) => Boolean(chartCell(id, level)),
		);
		if (!query) {
			return codeError(400, "bad_request", { stable: true });
		}
		const res = await leaderboardJson(query, { budgetMs: BUDGET_MS });
		const headers: Record<string, string> =
			res.status === 200
				? { "Cache-Control": CACHE }
				: res.status === 404
					? { "Cache-Control": CACHE_NO_DATA }
					: { "Cache-Control": "no-store", "Retry-After": "30" };
		if ("error" in res.body) {
			return codeError(res.status, res.body.error, { stable: true, headers });
		}
		return Response.json(res.body, { status: res.status, headers });
	} catch (err) {
		logger.warn(
			`leaderboard route: ${err instanceof Error ? err.message : err}`,
		);
		return codeError(503, "upstream_unavailable", {
			stable: true,
			headers: { "Retry-After": "30" },
		});
	}
}
