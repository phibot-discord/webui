import { unknownQueryRedirect } from "@/server/clean-query";
import { codeError, localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimitBy } from "@/server/rate-limit";
import {
	attachmentDisposition,
	resolveSuonasiOfflinePack,
	streamSuonasiOfflinePack,
} from "@/server/suonasi-offline-packs";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const RESOLVE_CACHE =
	"public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";
const REDIRECT_CACHE = "public, max-age=300, s-maxage=3600";

export async function GET(request: Request) {
	const junk = unknownQueryRedirect(request, ["id", "resolve", "stream"]);
	if (junk) return junk;
	const limited = rateLimitBy(
		`phira-offline-dl:${clientIp(request.headers)}`,
		30,
	);
	if (!limited.ok) return localizedRetryAfter(limited.retryAfter, "rate_limit");

	const url = new URL(request.url);
	const id = url.searchParams.get("id")?.trim() || "";
	const wantsResolve = url.searchParams.get("resolve") === "1";
	const wantsStream = url.searchParams.get("stream") === "1";

	if (wantsResolve) {
		const target = await resolveSuonasiOfflinePack(id);
		if (!target.ok) {
			return codeError(
				target.status,
				target.error === "not_found" ? "missing" : "suonasi_unavailable",
				{ stable: target.status === 404 },
			);
		}
		return Response.json(
			target.url
				? { url: target.url, filename: target.filename, size: target.size }
				: { filename: target.filename, size: target.size },
			{
				headers: {
					"Cache-Control": target.url ? RESOLVE_CACHE : "no-store",
				},
			},
		);
	}

	if (!wantsStream) {
		const target = await resolveSuonasiOfflinePack(id);
		if (!target.ok) {
			return codeError(
				target.status,
				target.error === "not_found" ? "missing" : "suonasi_unavailable",
				{ stable: target.status === 404 },
			);
		}
		if (target.url) {
			return new Response(null, {
				status: 302,
				headers: {
					Location: target.url,
					"Cache-Control": REDIRECT_CACHE,
				},
			});
		}
	}

	const streamed = await streamSuonasiOfflinePack(id);
	if (!streamed.ok) {
		return codeError(
			streamed.status,
			streamed.error === "not_found" ? "missing" : "suonasi_unavailable",
			{ stable: streamed.status === 404 },
		);
	}
	const headers: Record<string, string> = {
		"Content-Type": "application/zip",
		"Content-Disposition": attachmentDisposition(streamed.filename),
		"Cache-Control": "private, no-store",
		"X-Content-Type-Options": "nosniff",
	};
	if (streamed.length) headers["Content-Length"] = String(streamed.length);
	return new Response(streamed.body, { headers });
}
