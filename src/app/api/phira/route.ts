import { unknownQueryRedirect } from "@/server/clean-query";
import { codeError, localizedRetryAfter } from "@/server/i18n-http";
import { buildPhira, resolvePhira } from "@/server/phira";
import { publicObjectUrl } from "@/server/r2";
import { clientIp, rateLimitBy } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

const RESOLVE_CACHE =
	"public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";
const REDIRECT_CACHE = "public, max-age=300, s-maxage=3600";

export async function GET(request: Request) {
	const junk = unknownQueryRedirect(request, [
		"id",
		"level",
		"ver",
		"resolve",
		"stream",
	]);
	if (junk) return junk;
	const limited = rateLimitBy(`phira:${clientIp(request.headers)}`, 60);
	if (!limited.ok) return localizedRetryAfter(limited.retryAfter, "rate_limit");
	const url = new URL(request.url);
	const id = url.searchParams.get("id") || "";
	const level = url.searchParams.get("level") || "";
	const ver = url.searchParams.get("ver") || undefined;
	const wantsResolve = url.searchParams.get("resolve") === "1";
	const wantsStream = url.searchParams.get("stream") === "1";

	if (wantsResolve) {
		const target = await resolvePhira(id, level, ver);
		if ("error" in target) {
			return codeError(target.error === "bad_level" ? 400 : 404, target.error, {
				stable: true,
			});
		}
		const direct = publicObjectUrl(target.key);
		return Response.json(
			direct
				? { url: direct, filename: target.filename }
				: { filename: target.filename },
			{
				headers: {
					"Cache-Control": direct ? RESOLVE_CACHE : "no-store",
				},
			},
		);
	}

	if (!wantsStream) {
		const target = await resolvePhira(id, level, ver);
		if ("error" in target) {
			return codeError(target.error === "bad_level" ? 400 : 404, target.error, {
				stable: true,
			});
		}
		const direct = publicObjectUrl(target.key);
		if (direct) {
			return new Response(null, {
				status: 302,
				headers: {
					Location: direct,
					"Cache-Control": REDIRECT_CACHE,
				},
			});
		}
	}

	const built = await buildPhira(id, level, ver);
	if ("error" in built)
		return codeError(built.error === "bad_level" ? 400 : 404, built.error, {
			stable: true,
		});
	// Manifest ids are free text: a quote or backslash would end or escape the quoted name early
	const ascii = built.filename
		.replace(/[^\x20-\x7E]/g, "_")
		.replace(/["\\]/g, "");
	const headers: Record<string, string> = {
		"Content-Type": "application/octet-stream",
		"Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(built.filename)}`,
		"Cache-Control": "private, no-store",
	};
	if (built.length) headers["Content-Length"] = String(built.length);
	// Piped straight from R2: a buffered body would hit the 4.5 MB function response limit
	return new Response(built.body, { headers });
}
