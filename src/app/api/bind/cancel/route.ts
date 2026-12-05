import { authed } from "@/server/authed";
import { cancelQrBind } from "@/server/bind";
import { localizedRetryAfter } from "@/server/i18n-http";
import { rateLimitBy } from "@/server/rate-limit";

export async function POST(request?: Request) {
	return authed(async (userId) => {
		const limited = rateLimitBy(`cancel:${userId}`, 30);
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");

		const result = await cancelQrBind(userId);
		return Response.json(result);
	}, request);
}
