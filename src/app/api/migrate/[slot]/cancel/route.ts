import { authed } from "@/server/authed";
import { localizedRetryAfter } from "@/server/i18n-http";
import { asSlot, clearMigrateQr } from "@/server/migrate";
import { rateLimitBy } from "@/server/rate-limit";

export async function POST(
	request: Request,
	ctx: { params: Promise<{ slot: string }> },
) {
	const slot = asSlot((await ctx.params).slot);
	if (!slot) return new Response("not found", { status: 404 });
	return authed(async (userId) => {
		const limited = rateLimitBy(`cancel:${userId}`, 30);
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");

		await clearMigrateQr(userId, slot);
		return Response.json({ ok: true });
	}, request);
}
