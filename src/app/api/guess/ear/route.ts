import { clampStep, dailyId, puzzleKind } from "@/lib/guess";
import { junkQueryRedirect } from "@/server/clean-query";
import {
	earAnswer,
	earClip,
	earClueTokenOk,
	earProbe,
	earProbeTarget,
} from "@/server/guess-ear";
import { postGuess } from "@/server/guess-game";
import { localizedRetryAfter } from "@/server/i18n-http";
import {
	canOffloadCors,
	offloadKey,
	offloadToR2,
	r2OffloadReady,
	r2RedirectResponse,
} from "@/server/r2-offload";
import { clientIp, rateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

function sound(clip: Uint8Array | undefined, cache: string): Response {
	if (!clip) return new Response(null, { status: 503 });
	return new Response(new Uint8Array(clip), {
		headers: {
			"Content-Type": "audio/ogg",
			"Content-Disposition": 'inline; filename="clue.ogg"',
			"Cache-Control": cache,
			"X-Content-Type-Options": "nosniff",
		},
	});
}

async function serveEar(
	request: Request,
	key: string | undefined,
	load: () => Promise<Uint8Array | undefined>,
	cache: string,
): Promise<Response> {
	if (key && canOffloadCors(request) && r2OffloadReady()) {
		const res = await offloadToR2({
			key,
			version: "1",
			probeHead: true,
			load: async () => {
				const clip = await load();
				return clip
					? {
							body: clip,
							contentType: "audio/ogg",
							contentDisposition: 'inline; filename="clue.ogg"',
						}
					: undefined;
			},
		});
		if (res.kind === "redirect") return r2RedirectResponse(res.url, cache);
		if (res.kind === "missing") return new Response(null, { status: 503 });
		return sound(res.body, cache);
	}
	return sound(await load(), cache);
}

export async function GET(request: Request) {
	const junk = junkQueryRedirect(request, {
		probe: (value) => value === "1",
		p: () => true,
		s: () => true,
		k: () => true,
	});
	if (junk) return junk;
	const limited = rateLimit({ ip: `guess-ear:${clientIp(request.headers)}` });
	if (!limited.ok) return localizedRetryAfter(limited.retryAfter, "rate_limit");
	const params = new URL(request.url).searchParams;
	if (params.get("probe") === "1") {
		const target = await earProbeTarget();
		if (!target) return new Response(null, { status: 503 });
		const key = offloadKey(
			"guess-cache/ear",
			`probe:${target.today}:${target.song.id}`,
			".ogg",
		);
		return serveEar(request, key, () => earProbe(target.today), "no-store");
	}
	const puzzle = params.get("p") || "";
	const kind = puzzleKind(puzzle);
	if (!kind) return new Response(null, { status: 404 });
	const step = clampStep(params.get("s"));
	if (
		puzzle === dailyId() &&
		!earClueTokenOk(puzzle, step, params.get("k") ?? "")
	) {
		return new Response(null, {
			status: 403,
			headers: { "Cache-Control": "no-store" },
		});
	}
	const answer = await earAnswer(puzzle);
	if (!answer) return new Response(null, { status: 503 });
	const cache =
		kind === "daily"
			? "public, max-age=3600, s-maxage=86400"
			: "private, max-age=3600";
	const key = offloadKey(
		"guess-cache/ear",
		`clip:${puzzle}:${step}:${answer.id}`,
		".ogg",
	);
	return serveEar(request, key, () => earClip(puzzle, step), cache);
}

export async function POST(request: Request) {
	return postGuess(request, "ear");
}
