import { cloudSyncReady } from "@/phi/lib/cloud-sync";
import { isTapUserId } from "@/server/auth-tickets";
import { authed } from "@/server/authed";
import { jsonError, privateJson } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimit } from "@/server/rate-limit";
import {
	addRelayDevice,
	type RelayDevices,
	type RelayErr,
	relayDevices,
} from "@/server/save-relay";

function answer(result: RelayDevices | RelayErr): Response {
	if ("error" in result) {
		if (result.retryMinutes === undefined)
			return jsonError(result.status, result.error, result.error);
		return privateJson(
			{
				error: result.error,
				code: result.error,
				retryMinutes: result.retryMinutes,
			},
			{ status: result.status },
		);
	}
	return Response.json(result, {
		headers: { "Cache-Control": "private, no-store" },
	});
}

function refused(userId: string): Response | undefined {
	if (!cloudSyncReady()) return jsonError(404, "not_found", "not_found");
	if (isTapUserId(userId))
		return jsonError(403, "discord_only", "discord_only");
}

export async function GET() {
	return authed(
		async (userId) => refused(userId) ?? answer(await relayDevices(userId)),
	);
}

export async function POST(request: Request) {
	return authed(async (userId) => {
		const no = refused(userId);
		if (no) return no;
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		const body = (await request.json().catch(() => ({}))) as {
			device?: unknown;
		};
		const device =
			typeof body.device === "string" ? body.device.trim().slice(0, 32) : "";
		if (!device) return jsonError(400, "bad_request", "bad_request");
		return answer(await addRelayDevice(userId, device));
	});
}
