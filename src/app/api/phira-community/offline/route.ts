import { authed } from "@/server/authed";
import { jsonError } from "@/server/http";
import { localizedRenderError, localizedRetryAfter } from "@/server/i18n-http";
import { saveCommunityManualScores } from "@/server/phira-community-bound";
import { clientIp, rateLimit } from "@/server/rate-limit";

export async function POST(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok) {
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		}

		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return jsonError(400, "Invalid JSON body", "invalid_input");
		}
		if (
			!body ||
			typeof body !== "object" ||
			!("scores" in body) ||
			!body.scores ||
			typeof body.scores !== "object" ||
			Array.isArray(body.scores)
		) {
			return jsonError(400, "Expected { scores: Record }", "invalid_input");
		}

		const entries = Object.entries(body.scores as Record<string, unknown>);
		if (entries.length > 500) {
			return jsonError(400, "Too many entries", "invalid_input");
		}
		const scores: Record<string, { score: unknown; accuracy: unknown } | null> =
			{};
		for (const [chartId, val] of entries) {
			if (val === null) {
				scores[chartId] = null;
			} else if (val && typeof val === "object" && !Array.isArray(val)) {
				const rec = val as Record<string, unknown>;
				scores[chartId] = { score: rec.score, accuracy: rec.accuracy };
			} else {
				return jsonError(400, `Invalid score for ${chartId}`, "invalid_input");
			}
		}

		const result = await saveCommunityManualScores(userId, scores);
		if ("error" in result) return localizedRenderError(result);
		return Response.json(result, {
			headers: { "Cache-Control": "no-store" },
		});
	}, request);
}
