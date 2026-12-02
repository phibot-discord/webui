import { authed } from "@/server/authed";
import { jsonError } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { addRelayDevice, relayDevices } from "@/server/save-relay";
import { relayAnswer, relayRefused } from "@/server/save-relay-http";

export async function GET() {
	return authed(
		async (userId) =>
			relayRefused(userId) ?? relayAnswer(await relayDevices(userId)),
	);
}

export async function POST(request: Request) {
	return authed(async (userId) => {
		const no = relayRefused(userId);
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
		return relayAnswer(await addRelayDevice(userId, device));
	});
}
