import {
	type PhiraChartOption,
	parsePhiraChartInput,
	parsePhiraRank,
	phiraRoundDifficulty,
} from "@/lib/phira-account";
import { authed } from "@/server/authed";
import { localizedRenderError, localizedRetryAfter } from "@/server/i18n-http";
import {
	fetchPhiraChart,
	PhiraApiError,
	searchPhiraCharts,
} from "@/server/phira-api";
import { clientIp, rateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

function toOption(chart: {
	id: number;
	name: string;
	level: string;
	difficulty: number;
	charter: string;
	composer: string;
}): PhiraChartOption {
	return {
		id: chart.id,
		name: chart.name,
		level: chart.level,
		rank: parsePhiraRank(chart.level).rank,
		difficulty: phiraRoundDifficulty(chart.difficulty),
		charter: chart.charter,
		composer: chart.composer,
	};
}

export async function GET(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");

		const url = new URL(request.url);
		const q = url.searchParams.get("q") ?? "";
		const parsed = parsePhiraChartInput(q);
		if (!parsed) {
			return Response.json(
				{ count: 0, charts: [] },
				{ headers: { "Cache-Control": "no-store" } },
			);
		}
		try {
			if ("id" in parsed) {
				const chart = await fetchPhiraChart(parsed.id);
				return Response.json(
					{ count: chart ? 1 : 0, charts: chart ? [toOption(chart)] : [] },
					{ headers: { "Cache-Control": "no-store" } },
				);
			}
			const res = await searchPhiraCharts(parsed.query, { pageNum: 15 });
			return Response.json(
				{ count: res.count, charts: res.results.map(toOption) },
				{ headers: { "Cache-Control": "no-store" } },
			);
		} catch (err) {
			if (err instanceof PhiraApiError) {
				return localizedRenderError({
					error:
						err.code === "rate_limited"
							? "phira_rate_limited"
							: "phira_unavailable",
					status: 502,
				});
			}
			return localizedRenderError({
				error: "phira_unavailable",
				status: 502,
			});
		}
	});
}
