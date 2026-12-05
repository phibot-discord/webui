import { cloudSyncReady } from "@/phi/lib/cloud-sync";
import { isTapUserId } from "@/server/auth-tickets";
import { authed } from "@/server/authed";
import { bindCloudSync } from "@/server/bind";
import { jsonError, privateJson } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { cloudSyncSession } from "@/server/save-relay";

export const maxDuration = 60;

export async function POST(request: Request) {
	return authed(async (userId) => {
		if (!cloudSyncReady()) return jsonError(404, "not_found", "not_found");
		if (isTapUserId(userId))
			return jsonError(403, "discord_only", "discord_only");
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		const found = await cloudSyncSession(userId);
		if ("error" in found)
			return jsonError(found.status, found.error, found.error);
		const result = await bindCloudSync(userId, found.token);
		if ("error" in result)
			return jsonError(result.status, result.error, result.error);
		return privateJson(result);
	}, request);
}
