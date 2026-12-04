import type { YourScore } from "@/components/SongYourScores";
import type { chartStatus } from "@/lib/chart-status";
import { chartPoints } from "@/lib/past-self";
import { LEVEL } from "@/phi/lib/const";
import { loadSaveHistory } from "@/phi/lib/history";
import { authed } from "@/server/authed";
import { loadBound, saveRevision } from "@/server/bound";
import { cardEtag } from "@/server/cache";
import { getDataHost } from "@/server/data-host";
import { jsonEtagResponse, privateJson } from "@/server/http";
import { codeError, localizedRetryAfter } from "@/server/i18n-http";
import { logger } from "@/server/logger";
import { getPracticeList } from "@/server/practice-list";
import { clientIp, rateLimitBy } from "@/server/rate-limit";
import { songPageView, songSimilar } from "@/server/song-page";

export const dynamic = "force-dynamic";

const CACHE = "private, max-age=30";
const HISTORY_POINTS = 60;

export async function GET(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimitBy(
			`me-song:${userId}:${clientIp(request.headers)}`,
			60,
		);
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		const id = new URL(request.url).searchParams.get("id")?.trim() ?? "";
		if (!id || id.length > 200) return codeError(400, "bad_request");

		const host = await getDataHost();
		const historyJob = host.lib
			.getBoundToken(host.rt, userId)
			.then((token) =>
				token ? loadSaveHistory(host.rt, host.db, token) : undefined,
			)
			.catch((err) => {
				logger.warn(
					`song api history: ${err instanceof Error ? err.message : err}`,
				);
				return undefined;
			});
		const [got, view, practiceList] = await Promise.all([
			loadBound(host, userId, { memo: true }),
			songPageView(id, () => undefined),
			getPracticeList(userId).catch(() => []),
		]);
		if (!view) return codeError(404, "not_found");
		if ("error" in got) return privateJson({ state: "unbound" });

		const practiceRanks = practiceList
			.filter((item) => item.id === view.id)
			.map((item) => item.rank)
			.sort();
		const etag = cardEtag([
			"me-song",
			userId,
			saveRevision(got.save),
			view.id,
			practiceRanks.join(","),
		]);
		const history = await historyJob;
		const records = got.save.gameRecord[view.id] ?? [];
		const rows: YourScore[] = [];
		LEVEL.forEach((rank, i) => {
			const rec = records[i];
			const level = view.levels.find((l) => l.rank === rank);
			if (!rec || !(rec.score > 0) || !level) return;
			const points = chartPoints(history?.scoreHistory[view.id]?.[rank]);
			rows.push({
				rank,
				constant: level.constant,
				score: rec.score,
				acc: rec.acc,
				fc: rec.fc,
				rks: rec.rks,
				history: points
					.slice(-HISTORY_POINTS)
					.map(([t, acc]) => [t, Number(acc.toFixed(4))]),
			});
		});

		const similarPlayed: Record<
			string,
			{ status: ReturnType<typeof chartStatus>; acc: number }
		> = {};
		if (view.scored) {
			const similar = await songSimilar(view, (sid, rank) => {
				const rec = got.save.getScore(sid, rank);
				return rec && rec.score > 0
					? { score: rec.score, fc: rec.fc, acc: Number(rec.acc.toFixed(4)) }
					: undefined;
			});
			for (const list of Object.values(similar)) {
				for (const row of list) {
					if (row.status && row.status !== "none" && row.acc != null) {
						similarPlayed[`${row.id}:${row.rank}`] = {
							status: row.status,
							acc: row.acc,
						};
					}
				}
			}
		}

		return jsonEtagResponse(
			request,
			JSON.stringify({ state: "ok", rows, similarPlayed, practiceRanks }),
			etag,
			CACHE,
		);
	});
}
