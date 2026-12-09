import { clampStep, dailyId, puzzleKind } from "@/lib/guess";
import { junkQueryRedirect } from "@/server/clean-query";
import { answerFor, clueTokenOk, puzzleImage } from "@/server/guess";
import { localizedRetryAfter } from "@/server/i18n-http";
import {
	offloadKey,
	offloadToR2,
	r2OffloadReady,
	r2RedirectResponse,
} from "@/server/r2-offload";
import { clientIp, rateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

function imageResponse(image: Uint8Array, cache: string): Response {
	return new Response(new Uint8Array(image), {
		headers: {
			"Content-Type": "image/jpeg",
			"Content-Disposition": 'inline; filename="clue.jpg"',
			"Cache-Control": cache,
		},
	});
}

export async function GET(request: Request) {
	const junk = junkQueryRedirect(request, {
		p: () => true,
		s: () => true,
		k: () => true,
	});
	if (junk) return junk;
	const limited = rateLimit({ ip: `guess-img:${clientIp(request.headers)}` });
	if (!limited.ok) return localizedRetryAfter(limited.retryAfter, "rate_limit");
	const params = new URL(request.url).searchParams;
	const puzzle = params.get("p") || "";
	const kind = puzzleKind(puzzle);
	if (!kind) return new Response(null, { status: 404 });
	const step = clampStep(params.get("s"));
	if (
		puzzle === dailyId() &&
		!clueTokenOk(puzzle, step, params.get("k") ?? "")
	) {
		return new Response(null, {
			status: 403,
			headers: { "Cache-Control": "no-store" },
		});
	}
	const cache =
		kind === "daily"
			? "public, max-age=3600, s-maxage=86400"
			: "private, max-age=3600";
	const answer = await answerFor(puzzle);
	if (!answer) return new Response(null, { status: 503 });
	if (r2OffloadReady()) {
		const res = await offloadToR2({
			key: offloadKey(
				"guess-cache/img",
				`img:${puzzle}:${step}:${answer.id}`,
				".jpg",
			),
			version: "1",
			probeHead: true,
			load: async () => {
				const img = await puzzleImage(puzzle, step);
				return img
					? {
							body: img,
							contentType: "image/jpeg",
							contentDisposition: 'inline; filename="clue.jpg"',
						}
					: undefined;
			},
		});
		if (res.kind === "redirect") return r2RedirectResponse(res.url, cache);
		if (res.kind === "missing") return new Response(null, { status: 503 });
		return imageResponse(res.body, cache);
	}
	const image = await puzzleImage(puzzle, step);
	if (!image) return new Response(null, { status: 503 });
	return imageResponse(image, cache);
}
