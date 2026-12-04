import { authed } from "@/server/authed";
import { jsonError, privateJson } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimitBy } from "@/server/rate-limit";
import { diffBackup } from "@/server/save-relay";
import { relayRefused } from "@/server/save-relay-http";

export const maxDuration = 60;

const FILE_ID = /^[0-9a-f]{24}$/;

export async function GET(request: Request) {
	return authed(async (userId) => {
		const no = relayRefused(userId);
		if (no) return no;
		const limited = rateLimitBy(`backup-diff:${userId}`, 15);
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		const ipLimited = rateLimitBy(
			`backup-diff-ip:${clientIp(request.headers)}`,
			30,
		);
		if (!ipLimited.ok)
			return localizedRetryAfter(ipLimited.retryAfter, "rate_limit");
		const id = new URL(request.url).searchParams.get("id") ?? "";
		if (!FILE_ID.test(id)) return jsonError(400, "bad_request", "bad_request");
		const result = await diffBackup(userId, id);
		if ("error" in result)
			return jsonError(result.status, result.error, result.error);
		return privateJson({ diff: result.diff });
	});
}
