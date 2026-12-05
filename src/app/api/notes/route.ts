import { knownBackground } from "@/phi/lib/catalog";
import { patchNotes } from "@/phi/lib/notes";
import { authed } from "@/server/authed";
import { getDataHost } from "@/server/data-host";
import { codeError, localizedRetryAfter } from "@/server/i18n-http";
import { parseNotesPatch } from "@/server/notes-patch";
import { rateLimitBy } from "@/server/rate-limit";
import { ensureSongInfo } from "@/server/song-info";

export async function POST(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimitBy(`notes:${userId}`, 30);
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return codeError(400, "bad_request");
		}
		if (
			typeof body === "object" &&
			body !== null &&
			typeof (body as { cardBackground?: unknown }).cardBackground === "string"
		) {
			await ensureSongInfo();
		}
		const parsed = parseNotesPatch(body, knownBackground);
		if ("error" in parsed) {
			return codeError(400, "bad_request");
		}
		await patchNotes((await getDataHost()).db, userId, parsed.patch);
		return Response.json(parsed.reply, {
			headers: { "Cache-Control": "private, no-store" },
		});
	}, request);
}
