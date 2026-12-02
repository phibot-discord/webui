import { earliestEnd, tunnelEndCookie } from "@/lib/tunnel-reminder";
import { cloudSyncReady } from "@/phi/lib/cloud-sync";
import { isTapUserId } from "./auth-tickets";
import { jsonError, privateJson } from "./http";
import type { RelayDevices, RelayErr } from "./save-relay";

export function relayAnswer(result: RelayDevices | RelayErr): Response {
	if ("error" in result) {
		if (result.retryMinutes === undefined && result.renewAt === undefined)
			return jsonError(result.status, result.error, result.error);
		return privateJson(
			{
				error: result.error,
				code: result.error,
				retryMinutes: result.retryMinutes,
				renewAt: result.renewAt,
			},
			{ status: result.status },
		);
	}
	const now = Date.now();
	return Response.json(result, {
		headers: {
			"Cache-Control": "private, no-store",
			"Set-Cookie": tunnelEndCookie(
				earliestEnd(result.devices, Date.parse(result.now) || now),
				now,
				process.env.NODE_ENV === "production",
			),
		},
	});
}

export function relayRefused(userId: string): Response | undefined {
	if (!cloudSyncReady()) return jsonError(404, "not_found", "not_found");
	if (isTapUserId(userId))
		return jsonError(403, "discord_only", "discord_only");
}
