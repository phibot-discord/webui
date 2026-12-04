import { isPhiLocale, resolvePhiLocale } from "@/phi/lib/card-i18n";
import { cardStyles } from "@/phi/lib/card-styles";
import { cardDownloadFilename } from "@/server/cache";
import {
	CARD_FILE_EXT,
	isPublicKind,
	RENDER_VERSION,
	renderCard,
} from "@/server/cards";
import { junkQueryRedirect } from "@/server/clean-query";
import { cardResultResponse } from "@/server/http";
import {
	localizedError,
	localizedRenderError,
	localizedRetryAfter,
} from "@/server/i18n-http";
import { withDiscordUid } from "@/server/logger";
import { cardLinksReady } from "@/server/r2-base";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { userIdForSlug } from "@/server/share";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

const PUBLIC_CACHE = "public, s-maxage=300, stale-while-revalidate=86400";
/** Short-lived CDN cache without SWR so signed Worker links are never served near expiry */
const PUBLIC_LINK_CACHE = "public, s-maxage=300";

export async function GET(
	request: Request,
	ctx: { params: Promise<{ slug: string; kind: string }> },
) {
	const { slug, kind } = await ctx.params;
	const junk = junkQueryRedirect(request, {
		locale: (value) => isPhiLocale(value),
		style: (value) => cardStyles(kind)?.some((s) => s === value) ?? false,
		download: (value) => value === "1",
	});
	if (junk) return junk;
	if (!isPublicKind(kind)) return localizedError(404, "unknown_card");
	// Before the slug lookup, so guessing slugs is limited too
	const limited = rateLimit({ ip: clientIp(request.headers) });
	if (!limited.ok) return localizedRetryAfter(limited.retryAfter, "rate_limit");
	const userId = await userIdForSlug(slug);
	if (!userId) return localizedError(404, "share_not_found");

	return withDiscordUid(userId, async () => {
		const url = new URL(request.url);
		const download = url.searchParams.get("download") === "1";
		const localeParam = url.searchParams.get("locale");
		const result = await renderCard(userId, kind, {
			locale: resolvePhiLocale(
				localeParam,
				request.headers.get("accept-language"),
			),
			ifNoneMatch: request.headers.get("if-none-match"),
			download,
			direct: cardLinksReady(),
			linkCacheControl: "public, max-age=3600",
			style: url.searchParams.get("style") ?? undefined,
		});
		if ("error" in result) return localizedRenderError(result);
		if (result.link) {
			const headers = new Headers({
				Location: (download ? result.downloadLink : result.link) ?? result.link,
				"Cache-Control": PUBLIC_LINK_CACHE,
				"X-Phi-Render": RENDER_VERSION,
			});
			if (!localeParam) headers.append("Vary", "Accept-Language");
			return new Response(null, { status: 302, headers });
		}
		return cardResultResponse(result, {
			cacheControl: result.transient ? "no-store" : PUBLIC_CACHE,
			filename: download
				? cardDownloadFilename(kind, CARD_FILE_EXT)
				: undefined,
			vary: localeParam ? undefined : "Accept-Language",
		});
	});
}
