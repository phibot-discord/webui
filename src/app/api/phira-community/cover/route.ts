import { suonasiOfflineCoverKey } from "@/lib/phira-community";
import { authed } from "@/server/authed";
import { localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimit } from "@/server/rate-limit";
import {
	fetchSuonasiCatalog,
	fetchSuonasiOfflineCover,
} from "@/server/suonasi-api";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok) {
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		}

		const id = new URL(request.url).searchParams.get("id")?.trim() ?? "";
		if (!id || id.length > 64) {
			return new Response("Not Found", { status: 404 });
		}
		const catalog = await fetchSuonasiCatalog().catch(() => null);
		const chart = catalog?.charts.find((c) => c.id === id && c.isOffline);
		if (
			!catalog ||
			!chart?.coverUrl ||
			!suonasiOfflineCoverKey(chart.coverUrl)
		) {
			return new Response("Not Found", { status: 404 });
		}
		const img = await fetchSuonasiOfflineCover(chart.coverUrl, {
			cachedOnly: catalog.stale,
		});
		if (!img) {
			return new Response("Not Found", { status: 404 });
		}
		return new Response(new Uint8Array(img.bytes), {
			status: 200,
			headers: {
				"Content-Type": img.mime,
				"Cache-Control": "private, max-age=86400",
				"X-Content-Type-Options": "nosniff",
			},
		});
	});
}
