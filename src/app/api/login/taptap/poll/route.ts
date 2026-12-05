import { tapLoginIdFrom } from "@/server/auth-tickets";
import { isQrResume } from "@/server/bind";
import { assertSameOrigin } from "@/server/http";
import {
	localizedBindError,
	localizedError,
	localizedErrorBody,
	localizedRetryAfter,
} from "@/server/i18n-http";
import { clientIp, rateLimitBy } from "@/server/rate-limit";
import { finishTapLogin, peekTapLogin } from "@/server/tap-login";
import { tapWaitNdjson } from "@/server/tap-stream";

export const maxDuration = 180;

export async function POST(request: Request) {
	const denied = assertSameOrigin(request);
	if (denied) return denied;
	const ipLimit = rateLimitBy(`poll-ip:${clientIp(request.headers)}`, 60);
	if (!ipLimit.ok) return localizedRetryAfter(ipLimit.retryAfter, "rate_limit");
	const loginId = tapLoginIdFrom(request.headers);
	if (!loginId) return localizedError(404, "qr_missing");
	const limited = rateLimitBy(`poll:${loginId}`, 60);
	if (!limited.ok) return localizedRetryAfter(limited.retryAfter, "rate_limit");
	const peeked = await peekTapLogin(loginId);
	if (isQrResume(peeked)) {
		return tapWaitNdjson(
			"-",
			async () => {
				const result = await finishTapLogin(loginId, peeked.resume);
				if ("error" in result) return localizedErrorBody(result);
				return { status: "ready", ...result };
			},
			"bind_failed",
		);
	}
	if ("error" in peeked) return localizedBindError(peeked);
	return Response.json(peeked);
}
