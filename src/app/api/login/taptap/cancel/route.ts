import {
	isSecureRequest,
	tapLoginClearCookie,
	tapLoginIdFrom,
} from "@/server/auth-tickets";
import { assertSameOrigin } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimitBy } from "@/server/rate-limit";
import { clearTapLogin } from "@/server/tap-login";

export async function POST(request: Request) {
	const denied = assertSameOrigin(request);
	if (denied) return denied;
	const limited = rateLimitBy(`tap-cancel:${clientIp(request.headers)}`, 30);
	if (!limited.ok) return localizedRetryAfter(limited.retryAfter, "rate_limit");
	const loginId = tapLoginIdFrom(request.headers);
	if (loginId) await clearTapLogin(loginId);
	const res = Response.json({ ok: true });
	res.headers.append(
		"Set-Cookie",
		tapLoginClearCookie(isSecureRequest(request.headers, request.url)),
	);
	return res;
}
