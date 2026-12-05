import { authed } from "@/server/authed";
import { jsonError } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { changeRelayDevice, type TunnelChange } from "@/server/save-relay";
import { relayAnswer, relayRefused } from "@/server/save-relay-http";

const CHANGES: readonly TunnelChange[] = ["renew", "rename", "revoke"];
const KEY = /^[A-Za-z0-9+/]{43}=$/;

function cleanDeviceName(raw: unknown): string {
	if (typeof raw !== "string") return "";
	let out = "";
	for (let i = 0; i < raw.length; i++) {
		const code = raw.charCodeAt(i);
		if (code >= 0x20 && code !== 0x7f) out += raw[i];
	}
	return out.trim().slice(0, 32);
}

export async function POST(request: Request) {
	return authed(async (userId) => {
		const no = relayRefused(userId);
		if (no) return no;
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		const body = (await request.json().catch(() => ({}))) as {
			action?: unknown;
			id?: unknown;
			device?: unknown;
		};
		const change = CHANGES.find((c) => c === body.action);
		const id = typeof body.id === "string" ? body.id : "";
		const device = cleanDeviceName(body.device);
		if (!change || !KEY.test(id) || (change === "rename" && !device))
			return jsonError(400, "bad_request", "bad_request");
		return relayAnswer(
			await changeRelayDevice(
				userId,
				change,
				id,
				change === "rename" ? device : undefined,
			),
		);
	}, request);
}
