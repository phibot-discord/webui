import { parsePhiraUserInput } from "@/lib/phira-account";
import { authed } from "@/server/authed";
import { localizedRenderError, localizedRetryAfter } from "@/server/i18n-http";
import {
	fetchPhiraUser,
	PhiraApiError,
	searchPhiraUsers,
} from "@/server/phira-api";
import { clientIp, rateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

export async function GET(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");

		const url = new URL(request.url);
		const q = url.searchParams.get("q") ?? "";
		const parsed = parsePhiraUserInput(q);
		if (!parsed) {
			return Response.json(
				{ users: [] },
				{ headers: { "Cache-Control": "no-store" } },
			);
		}
		try {
			if ("id" in parsed) {
				const user = await fetchPhiraUser(parsed.id);
				return Response.json(
					{ users: user ? [user] : [] },
					{ headers: { "Cache-Control": "no-store" } },
				);
			}
			const users = await searchPhiraUsers(parsed.query, 10);
			return Response.json(
				{ users },
				{ headers: { "Cache-Control": "no-store" } },
			);
		} catch (err) {
			if (err instanceof PhiraApiError) {
				return localizedRenderError({
					error:
						err.code === "rate_limited"
							? "phira_rate_limited"
							: "phira_unavailable",
					status: 502,
				});
			}
			return localizedRenderError({
				error: "phira_unavailable",
				status: 502,
			});
		}
	});
}
