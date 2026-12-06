import { negotiateLocale } from "@/i18n/config";
import { cookieLocale, localeSetCookie } from "@/i18n/server";
import { CARD_DIRECT_HEADER, CARD_PROGRESS_HEADER } from "@/lib/card-progress";
import { isPhiraCommunityKind } from "@/lib/phira-community";
import { parsePhiLocale } from "@/phi/lib/card-i18n";
import { authed } from "@/server/authed";
import { cardDownloadFilename } from "@/server/cache";
import { parseB30Filter } from "@/server/card-kinds";
import { type PaintStream, paintStream } from "@/server/card-stream";
import { CARD_FILE_EXT, clampCount, RENDER_VERSION } from "@/server/cards";
import { cardResultResponse, jsonError, wantsReload } from "@/server/http";
import {
	codeError,
	localizedError,
	localizedErrorBody,
	localizedRenderError,
	localizedRetryAfter,
} from "@/server/i18n-http";
import { logger } from "@/server/logger";
import { renderPhiraCommunityCard } from "@/server/phira-community-cards";
import { cardLinksReady } from "@/server/r2-base";
import { clientIp, rateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

const PRIVATE_CACHE = "private, no-cache";

export async function GET(
	request: Request,
	ctx: { params: Promise<{ kind: string }> },
) {
	return authed(async (userId) => {
		const { kind } = await ctx.params;
		if (!isPhiraCommunityKind(kind)) {
			return localizedError(404, "unknown_card");
		}

		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok) {
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		}

		const url = new URL(request.url);
		const count = clampCount(url.searchParams.get("count"));
		const stats = url.searchParams.get("stats");
		const sdp3 = url.searchParams.get("sdp3");
		const download = url.searchParams.get("download") === "1";
		const acceptLanguage = request.headers.get("accept-language");
		const uiCookie = cookieLocale(request.headers);
		const wantsProgress =
			!download && request.headers.get(CARD_PROGRESS_HEADER) === "1";
		const wantsDirect = request.headers.get(CARD_DIRECT_HEADER) === "1";
		const directReady = cardLinksReady();
		if (wantsProgress && !wantsDirect && directReady) {
			return localizedError(409, "reload_needed");
		}

		const opts: Parameters<typeof renderPhiraCommunityCard>[2] = {
			count,
			locale:
				parsePhiLocale(url.searchParams.get("locale")) ??
				parsePhiLocale(acceptLanguage) ??
				uiCookie,
			fallbackLocale: negotiateLocale(undefined, acceptLanguage),
			ifNoneMatch: request.headers.get("if-none-match"),
			showRecordStats: stats === "1" ? true : stats === "0" ? false : undefined,
			stddevExcludeP3: sdp3 === "1" ? true : sdp3 === "0" ? false : undefined,
			download,
			direct: directReady,
			linkCacheControl: "private, max-age=3600",
			epoch: url.searchParams.get("epoch") ?? undefined,
			style: url.searchParams.get("style") ?? undefined,
			b30Filter:
				kind === "b30"
					? parseB30Filter(url.searchParams.get("filter"))
					: undefined,
			fresh: wantsReload(request.headers),
			signal: request.signal,
		};

		const withLocaleCookie = (res: Response, uiLocale?: string) => {
			if (
				!uiCookie &&
				uiLocale &&
				(uiLocale === "en" || uiLocale === "zh" || uiLocale === "ja")
			) {
				res.headers.append("Set-Cookie", localeSetCookie(uiLocale));
			}
			return res;
		};

		const respond = async (
			result: Awaited<ReturnType<typeof renderPhiraCommunityCard>>,
		) => {
			if ("error" in result) return localizedRenderError(result);
			if (result.link) {
				if (download) {
					const res = new Response(null, {
						status: 302,
						headers: {
							Location: result.downloadLink ?? result.link,
							"Cache-Control": "private, no-store",
							Vary: "Cookie",
							"X-Phi-Render": RENDER_VERSION,
						},
					});
					return withLocaleCookie(res, result.uiLocale);
				}
				if (wantsProgress) {
					if (!wantsDirect) return localizedError(409, "reload_needed");
					const s = paintStream();
					const headers = new Headers({
						Vary: "Cookie",
						"X-Phi-Render": RENDER_VERSION,
					});
					if (!uiCookie && result.uiLocale) {
						headers.append("Set-Cookie", localeSetCookie(result.uiLocale));
					}
					const res = s.response(headers);
					s.done({
						url: result.link,
						etag: result.etag,
						mime: result.mime,
						stats: result.stats,
					});
					return res;
				}
				const res = new Response(null, {
					status: 302,
					headers: {
						Location: result.link,
						"Cache-Control": "private, no-store",
						Vary: "Cookie",
						"X-Phi-Render": RENDER_VERSION,
					},
				});
				return withLocaleCookie(res, result.uiLocale);
			}
			const res = cardResultResponse(result, {
				cacheControl: result.transient ? "no-store" : PRIVATE_CACHE,
				filename: download
					? cardDownloadFilename(`phira-community-${kind}`, CARD_FILE_EXT)
					: undefined,
				renderVersion: RENDER_VERSION,
			});
			return withLocaleCookie(res, result.uiLocale);
		};

		if (!wantsProgress) {
			return respond(await renderPhiraCommunityCard(userId, kind, opts));
		}
		return new Promise<Response>((resolve) => {
			let stream: PaintStream | undefined;
			const job = renderPhiraCommunityCard(userId, kind, {
				...opts,
				onPaint: ({ uiLocale }) => {
					stream = paintStream();
					const headers = new Headers();
					if (!uiCookie && uiLocale) {
						headers.append("Set-Cookie", localeSetCookie(uiLocale));
					}
					resolve(stream.response(headers));
				},
				onPhase: (phase) => stream?.phase(phase),
			});
			job.then(
				async (result) => {
					if (!stream) {
						resolve(await respond(result));
						return;
					}
					if (!("error" in result)) {
						if (result.link && wantsDirect) {
							stream.done({
								url: result.link,
								mime: result.mime,
								stats: result.stats,
								etag: result.transient ? undefined : result.etag,
							});
							return;
						}
						stream.done({
							bytes: result.bytes,
							mime: result.mime,
							stats: result.stats,
							etag: result.transient ? undefined : result.etag,
						});
						return;
					}
					const body = await localizedErrorBody(result).catch(() => ({
						error: result.error,
					}));
					stream.fail({ error: String(body.error), code: result.error });
				},
				async (err: unknown) => {
					logger.error("phira community card render failed", err);
					if (!stream) {
						resolve(
							await codeError(500, "render_failed").catch(() =>
								jsonError(500, "render_failed", "render_failed"),
							),
						);
						return;
					}
					const body = await localizedErrorBody({
						error: "render_failed",
						status: 500,
					}).catch(() => ({ error: "render_failed" }));
					stream.fail({ error: String(body.error), code: "render_failed" });
				},
			);
		});
	});
}
