import { authed } from "@/server/authed";
import { jsonError } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { rateLimitBy } from "@/server/rate-limit";
import { relayTunnels } from "@/server/save-relay";
import { relayRefused } from "@/server/save-relay-http";

export async function GET(request: Request) {
	return authed(async (userId) => {
		const no = relayRefused(userId);
		if (no) return no;
		const limited = rateLimitBy(`relay-file:${userId}`, 30);
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		const asked = new URL(request.url).searchParams;
		const listed = await relayTunnels(userId);
		if ("error" in listed)
			return jsonError(listed.status, listed.error, listed.error);
		const tunnel = listed.devices.find((d) => d.id === asked.get("id"));
		if (!tunnel) return jsonError(404, "not_found", "not_found");
		return new Response(tunnel.config, {
			headers: {
				"Content-Type": "application/octet-stream",
				"Content-Disposition": 'attachment; filename="phibot-save.conf"',
				"Cache-Control": "private, no-store",
			},
		});
	});
}
