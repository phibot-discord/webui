import { NextResponse } from "next/server";
import { isLocale } from "@/i18n/config";
import { localePath } from "@/lib/locale-path";
import { authed } from "@/server/authed";
import { localizedRetryAfter } from "@/server/i18n-http";
import { rateLimitBy } from "@/server/rate-limit";
import { claimSaveOnVisit } from "@/server/save-relay";

export const maxDuration = 60;

export async function GET(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimitBy(`visit:${userId}`, 30);
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		const asked = new URL(request.url).searchParams.get("locale");
		const locale = isLocale(asked) ? asked : "en";
		const bound = await claimSaveOnVisit(userId);
		const to = bound ? "/me/b30" : "/me?claim=none";
		return NextResponse.redirect(new URL(localePath(to, locale), request.url), {
			status: 303,
			headers: { "Cache-Control": "private, no-store" },
		});
	});
}
