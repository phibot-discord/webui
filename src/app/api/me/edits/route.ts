import { authed } from "@/server/authed";
import { codeError, localizedRetryAfter } from "@/server/i18n-http";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { clearSaveEdits, saveSaveEdits } from "@/server/save-edits";

export const maxDuration = 60;

export async function PUT(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return codeError(400, "bad_request");
		}
		const records =
			body && typeof body === "object" && "records" in body
				? (body as { records: unknown }).records
				: undefined;
		const result = await saveSaveEdits(userId, records);
		if ("error" in result)
			return codeError(result.status, result.error, { detail: result.detail });
		return Response.json(result, { headers: { "Cache-Control": "no-store" } });
	}, request);
}

export async function DELETE(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		const result = await clearSaveEdits(userId);
		if ("error" in result) return codeError(result.status, result.error);
		return Response.json(result, { headers: { "Cache-Control": "no-store" } });
	}, request);
}
