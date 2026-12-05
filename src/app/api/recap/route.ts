import { reviewLinked } from "@/lib/review-window";
import { loadSaveHistory } from "@/phi/lib/history";
import { authed } from "@/server/authed";
import { chartCatalog } from "@/server/charts";
import { getDataHost } from "@/server/data-host";
import { privateJson } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { loadManual } from "@/server/manual";
import { rateLimitBy } from "@/server/rate-limit";
import { hasRecap } from "@/server/recap-ready";
import { reviewPhaseNow } from "@/server/review";

export const dynamic = "force-dynamic";

export async function GET() {
	return authed(async (userId) => {
		const limited = rateLimitBy(`recap:${userId}`, 60);
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		if (!reviewLinked(reviewPhaseNow()))
			return privateJson({ ready: false, closed: true });
		const host = await getDataHost();
		const [manual, token, catalog] = await Promise.all([
			loadManual(host.db, userId),
			host.lib.getBoundToken(host.rt, userId),
			chartCatalog(),
		]);
		if (manual || !token) return privateJson({ ready: false });
		const history = await loadSaveHistory(host.rt, host.db, token);
		return privateJson({ ready: hasRecap(history, catalog.list) });
	});
}
