import { authed } from "@/server/authed";
import { refreshSave } from "@/server/bound";
import { localizedErrorBody, localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { tapWaitNdjson } from "@/server/tap-stream";

export const maxDuration = 180;

export async function POST(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");

		return tapWaitNdjson(
			userId,
			async () => {
				const result = await refreshSave(userId);
				if ("error" in result) return localizedErrorBody(result);
				return {
					ok: true,
					lastSynced: result.lastSynced,
					epoch: result.epoch,
					cooldownMs: result.cooldownMs,
					summary: result.summary,
				};
			},
			"refresh_failed",
		);
	}, request);
}
