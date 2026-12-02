import { authed } from "@/server/authed";
import { jsonError } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { changeRelayDevice, type TunnelChange } from "@/server/save-relay";
import { relayAnswer, relayRefused } from "@/server/save-relay-http";

const CHANGES: readonly TunnelChange[] = ["renew", "rename", "revoke"];
const KEY = /^[A-Za-z0-9+/]{43}=$/;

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
		const device =
			typeof body.device === "string" ? body.device.trim().slice(0, 32) : "";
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
	});
}
