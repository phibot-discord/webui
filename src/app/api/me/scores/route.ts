import { inGameSongs } from "@/lib/chart-catalog";
import { authed } from "@/server/authed";
import { loadBound, saveRevision } from "@/server/bound";
import { cardEtag } from "@/server/cache";
import { browseMine } from "@/server/chart-browse";
import { chartCatalog } from "@/server/charts";
import { getDataHost } from "@/server/data-host";
import { jsonEtagResponse, privateJson } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimitBy } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

const CACHE = "private, max-age=30";

export async function GET(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimitBy(
			`me-scores:${userId}:${clientIp(request.headers)}`,
			60,
		);
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		const [host, catalog] = await Promise.all([getDataHost(), chartCatalog()]);
		const got = await loadBound(host, userId, { memo: true });
		if ("error" in got) return privateJson({ mine: null });
		const etag = cardEtag([
			"me-scores",
			userId,
			saveRevision(got.save),
			catalog.etag,
		]);
		const mine = browseMine(got.save, inGameSongs(catalog.list));
		return jsonEtagResponse(request, JSON.stringify({ mine }), etag, CACHE);
	});
}
