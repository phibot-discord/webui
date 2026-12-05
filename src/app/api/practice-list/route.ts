import {
	PRACTICE_MAX,
	type PracticeItem,
	practiceItem,
} from "@/lib/practice-list";
import { authed } from "@/server/authed";
import { chartCell } from "@/server/charts";
import { privateJson } from "@/server/http";
import { codeError, localizedRetryAfter } from "@/server/i18n-http";
import {
	dropPracticeItem,
	keepPracticeItem,
	keepPracticeItems,
} from "@/server/practice-list";
import { rateLimitBy } from "@/server/rate-limit";
import { ensureSongInfo } from "@/server/song-info";

export async function POST(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimitBy(`practice-list:${userId}`, 30);
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		const body = (await request.json().catch(() => null)) as Record<
			string,
			unknown
		> | null;
		if (typeof body !== "object" || body === null)
			return codeError(400, "bad_request");
		if (body.op === "remove") {
			if (typeof body.id !== "string" || typeof body.rank !== "string")
				return codeError(400, "bad_request");
			await dropPracticeItem(userId, body.id, body.rank);
			return privateJson({ ok: true });
		}
		if (body.op === "addMany") {
			if (
				!Array.isArray(body.items) ||
				body.items.length === 0 ||
				body.items.length > PRACTICE_MAX
			)
				return codeError(400, "bad_request");
			const now = Date.now();
			const valid: PracticeItem[] = [];
			for (const raw of body.items) {
				const parsed = practiceItem(raw, now);
				if (!parsed) return codeError(400, "bad_request");
				valid.push(parsed);
			}
			await ensureSongInfo();
			for (const item of valid) {
				const cell = chartCell(item.id, item.rank);
				if (!cell || !(cell[0] > 0)) return codeError(400, "bad_request");
			}
			const res = await keepPracticeItems(userId, valid);
			if (res.added === 0 && res.full) return codeError(409, "practice_full");
			return privateJson({ ok: true, added: res.added, full: res.full });
		}
		if (body.op !== "add") return codeError(400, "bad_request");
		const item = practiceItem(body, Date.now());
		if (!item) return codeError(400, "bad_request");
		await ensureSongInfo();
		const cell = chartCell(item.id, item.rank);
		if (!cell || !(cell[0] > 0)) return codeError(400, "bad_request");
		const kept = await keepPracticeItem(userId, item);
		if (kept === "full") return codeError(409, "practice_full");
		return privateJson({ ok: true });
	}, request);
}
