import { authed } from "@/server/authed";
import { getDataHost } from "@/server/data-host";
import { privateJson } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { rateLimitBy } from "@/server/rate-limit";
import { unlocksFor } from "@/server/unlocks";

export const dynamic = "force-dynamic";

export async function GET() {
	return authed(async (userId) => {
		const limited = rateLimitBy(`unlocks:${userId}`, 60);
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		return privateJson(await unlocksFor(await getDataHost(), userId));
	});
}
