import { auth } from "@/auth";
import { authed } from "@/server/authed";
import { codeError, localizedRetryAfter } from "@/server/i18n-http";
import { clearManual, type ManualInput, saveManual } from "@/server/manual";
import { clientIp, rateLimit } from "@/server/rate-limit";

export const maxDuration = 60;

export async function PUT(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		let body: ManualInput;
		try {
			body = (await request.json()) as ManualInput;
		} catch {
			return codeError(400, "bad_request");
		}
		const session = await auth();
		const result = await saveManual(
			userId,
			body,
			session?.user?.name?.trim() || "Player",
		);
		if ("error" in result)
			return codeError(result.status, result.error, { detail: result.detail });
		return Response.json(result);
	}, request);
}

export async function DELETE(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		const had = await clearManual(userId);
		return Response.json({ ok: true, had });
	}, request);
}
