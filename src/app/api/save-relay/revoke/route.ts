import { cloudSyncReady } from "@/phi/lib/cloud-sync";
import { isTapUserId } from "@/server/auth-tickets";
import { authed } from "@/server/authed";
import { jsonError, privateJson } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { revokeCloudSync } from "@/server/save-relay";

export const maxDuration = 60;

export async function POST(request: Request) {
	return authed(async (userId) => {
		if (!cloudSyncReady()) return jsonError(404, "not_found", "not_found");
		if (isTapUserId(userId))
			return jsonError(403, "discord_only", "discord_only");
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		const result = await revokeCloudSync(userId);
		if ("error" in result)
			return jsonError(result.status, result.error, result.error);
		return privateJson(result);
	}, request);
}
