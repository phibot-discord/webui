import { authed } from "@/server/authed";
import { localizedRenderError, localizedRetryAfter } from "@/server/i18n-http";
import { refreshPhiraCommunity } from "@/server/phira-community-bound";
import { clientIp, rateLimit } from "@/server/rate-limit";

export const maxDuration = 180;

export async function POST(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok) {
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		}

		const result = await refreshPhiraCommunity(userId);
		if ("error" in result) return localizedRenderError(result);
		return Response.json(
			{
				ok: true,
				lastSynced: result.lastSynced,
				epoch: result.epoch,
				cooldownMs: result.cooldownMs,
				summary: result.summary,
			},
			{ headers: { "Cache-Control": "no-store" } },
		);
	}, request);
}
