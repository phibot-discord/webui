import {
	isSecureRequest,
	tapLoginIdFrom,
	tapLoginSetCookie,
} from "@/server/auth-tickets";
import { assertSameOrigin } from "@/server/http";
import { localizedErrorBody, localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { clearTapLogin, newLoginId, startTapLogin } from "@/server/tap-login";
import { tapWaitNdjson } from "@/server/tap-stream";

export const maxDuration = 60;

export async function POST(request: Request) {
	const denied = assertSameOrigin(request);
	if (denied) return denied;
	const limited = rateLimit({ ip: clientIp(request.headers) });
	if (!limited.ok) return localizedRetryAfter(limited.retryAfter, "rate_limit");

	const body = (await request.json().catch(() => ({}))) as {
		server?: string;
		global?: boolean;
	};
	const previous = tapLoginIdFrom(request.headers);
	const loginId = newLoginId();
	const res = tapWaitNdjson(
		"-",
		async () => {
			if (previous) await clearTapLogin(previous);
			const result = await startTapLogin(loginId, body.server, body.global);
			if ("error" in result) return localizedErrorBody(result);
			return result;
		},
		"bind_failed",
	);
	res.headers.append(
		"Set-Cookie",
		tapLoginSetCookie(loginId, isSecureRequest(request.headers, request.url)),
	);
	return res;
}
