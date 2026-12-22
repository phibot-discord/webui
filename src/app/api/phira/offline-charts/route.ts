import { unknownQueryRedirect } from "@/server/clean-query";
import { localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimitBy } from "@/server/rate-limit";
import { listSuonasiOfflinePacks } from "@/server/suonasi-offline-packs";

export const dynamic = "force-dynamic";

const CACHE = "public, max-age=60, s-maxage=300, stale-while-revalidate=3600";

export async function GET(request: Request) {
	const junk = unknownQueryRedirect(request, []);
	if (junk) return junk;
	const limited = rateLimitBy(
		`phira-offline-list:${clientIp(request.headers)}`,
		60,
	);
	if (!limited.ok) return localizedRetryAfter(limited.retryAfter, "rate_limit");

	try {
		const list = await listSuonasiOfflinePacks();
		const charts = list.charts.map((c) => ({
			id: c.id,
			number: c.number,
			name: c.name,
			difficulty: c.difficulty,
			badge: c.badge,
			rank: c.rank,
			filename: c.filename,
			size: c.size,
			hasCover: c.hasCover,
		}));
		return Response.json(
			{
				version: list.version,
				revision: list.revision,
				charts,
				...(list.stale ? { savedAt: list.fetchedAt } : {}),
			},
			{ headers: { "Cache-Control": CACHE } },
		);
	} catch {
		return Response.json(
			{ error: "suonasi_unavailable" },
			{ status: 502, headers: { "Cache-Control": "no-store" } },
		);
	}
}
