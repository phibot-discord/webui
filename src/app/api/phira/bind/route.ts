import { authed } from "@/server/authed";
import { localizedBindError, localizedRetryAfter } from "@/server/i18n-http";
import { bindPhiraAccount } from "@/server/phira-bound";
import { clientIp, rateLimit } from "@/server/rate-limit";

export const maxDuration = 180;

export async function POST(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");

		const body = (await request.json().catch(() => ({}))) as { id?: unknown };
		const result = await bindPhiraAccount(userId, body.id);
		if ("error" in result) return localizedBindError(result);
		return Response.json(result, {
			headers: { "Cache-Control": "no-store" },
		});
	}, request);
}
