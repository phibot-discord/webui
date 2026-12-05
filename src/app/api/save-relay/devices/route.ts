import { authed } from "@/server/authed";
import { jsonError } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimit, rateLimitBy } from "@/server/rate-limit";
import { addRelayDevice, relayDevices } from "@/server/save-relay";
import { relayAnswer, relayRefused } from "@/server/save-relay-http";

function cleanDeviceName(raw: unknown): string {
	if (typeof raw !== "string") return "";
	let out = "";
	for (let i = 0; i < raw.length; i++) {
		const code = raw.charCodeAt(i);
		if (code >= 0x20 && code !== 0x7f) out += raw[i];
	}
	return out.trim().slice(0, 32);
}

export async function GET() {
	return authed(async (userId) => {
		const no = relayRefused(userId);
		if (no) return no;
		const limited = rateLimitBy(`relay-devices:${userId}`, 60);
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		return relayAnswer(await relayDevices(userId));
	});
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
		const device = cleanDeviceName(body.device);
		if (!device) return jsonError(400, "bad_request", "bad_request");
		return relayAnswer(await addRelayDevice(userId, device));
	}, request);
}
