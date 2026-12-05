import { authed } from "@/server/authed";
import { privateJson } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { rateLimitBy } from "@/server/rate-limit";
import { createShare, revokeShare } from "@/server/share";

export async function POST(request?: Request) {
	return authed(async (userId) => {
		const limited = rateLimitBy(`share:${userId}`, 20);
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		const slug = await createShare(userId);
		return privateJson({ slug });
	}, request);
}

export async function DELETE(request?: Request) {
	return authed(async (userId) => {
		const limited = rateLimitBy(`share:${userId}`, 20);
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		await revokeShare(userId);
		return privateJson({ ok: true });
	}, request);
}
