import { authed } from "@/server/authed";
import { localizedRetryAfter } from "@/server/i18n-http";
import { resetMigrate } from "@/server/migrate";
import { clientIp, rateLimit } from "@/server/rate-limit";

export async function POST(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");

		await resetMigrate(userId);
		return Response.json({ ok: true });
	}, request);
}
