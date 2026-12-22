import {
	suonasiLegacyCoverStem,
	suonasiOfflineCoverKey,
	suonasiOfflineCoverPath,
} from "@/lib/phira-community";
import { unknownQueryRedirect } from "@/server/clean-query";
import { localizedRetryAfter } from "@/server/i18n-http";
import { isPhiraR2Stored } from "@/server/phira-r2-cache";
import { clientIp, rateLimitBy } from "@/server/rate-limit";
import {
	fetchSuonasiCatalog,
	fetchSuonasiOfflineCover,
	suonasiConfigured,
	suonasiLegacyCoverR2Key,
	suonasiOfflineCoverR2Key,
} from "@/server/suonasi-api";
import { phiraCachePublicUrl } from "@/server/suonasi-offline-packs";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
	const junk = unknownQueryRedirect(request, ["id"]);
	if (junk) return junk;
	const limited = rateLimitBy(
		`phira-offline-cover:${clientIp(request.headers)}`,
		120,
	);
	if (!limited.ok) return localizedRetryAfter(limited.retryAfter, "rate_limit");

	if (!suonasiConfigured()) {
		return new Response("Not Found", { status: 404 });
	}
	const id = new URL(request.url).searchParams.get("id")?.trim() ?? "";
	if (!id || id.length > 64) {
		return new Response("Not Found", { status: 404 });
	}
	const catalog = await fetchSuonasiCatalog().catch(() => null);
	const chart = catalog?.charts.find((c) => c.id === id && c.isOffline);
	if (!catalog || !chart?.coverUrl || !suonasiOfflineCoverKey(chart.coverUrl)) {
		return new Response("Not Found", { status: 404 });
	}
	const legacyStem = suonasiLegacyCoverStem(chart.coverUrl);
	if (legacyStem) {
		const direct = phiraCachePublicUrl(suonasiLegacyCoverR2Key(legacyStem));
		if (direct) {
			return new Response(null, {
				status: 302,
				headers: {
					Location: direct,
					"Cache-Control": "public, max-age=86400, s-maxage=86400",
				},
			});
		}
	}
	const coverPath = suonasiOfflineCoverPath(chart.coverUrl);
	if (coverPath) {
		const r2Key = suonasiOfflineCoverR2Key(coverPath);
		const direct = isPhiraR2Stored(r2Key)
			? phiraCachePublicUrl(r2Key)
			: undefined;
		if (direct) {
			return new Response(null, {
				status: 302,
				headers: {
					Location: direct,
					"Cache-Control": "public, max-age=86400, s-maxage=86400",
				},
			});
		}
	}
	const img = await fetchSuonasiOfflineCover(chart.coverUrl, {
		awaitR2: true,
		cachedOnly: catalog.stale,
	});
	if (!img) {
		return new Response("Not Found", { status: 404 });
	}
	if (img.stored) {
		const direct = phiraCachePublicUrl(img.r2Key);
		if (direct) {
			return new Response(null, {
				status: 302,
				headers: {
					Location: direct,
					"Cache-Control": "public, max-age=86400, s-maxage=86400",
				},
			});
		}
	}
	return new Response(new Uint8Array(img.bytes), {
		status: 200,
		headers: {
			"Content-Type": img.mime,
			"Cache-Control":
				"public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
			"X-Content-Type-Options": "nosniff",
		},
	});
}
