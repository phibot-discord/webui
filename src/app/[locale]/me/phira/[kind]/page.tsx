import "@/app/styles/card-view.css";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { preconnect } from "react-dom";
import { auth } from "@/auth";
import { CardNav } from "@/components/CardNav";
import { CardStage } from "@/components/CardStage";
import { Desk } from "@/components/Desk";
import { getMessages, signInHref } from "@/i18n/server";
import {
	cardStyles,
	isStyledKind,
	parseCardStyle,
} from "@/phi/lib/card-styles";
import { backgroundLabel, knownBackground } from "@/phi/lib/catalog";
import { getNotes } from "@/phi/lib/notes";
import { clampCount, isCardKind, parseB30Filter } from "@/server/card-kinds";
import { getDataHost } from "@/server/data-host";
import { withDiscordUid } from "@/server/logger";
import { pageOg } from "@/server/og-meta";
import { loadPhiraCardDesk } from "@/server/phira-card-desk";
import { cardLinkOrigin } from "@/server/r2-base";

export const dynamic = "force-dynamic";

export async function generateMetadata({
	params,
}: {
	params: Promise<{ kind: string }>;
}): Promise<Metadata> {
	const [{ kind }, { m }] = await Promise.all([params, getMessages()]);
	if (!isCardKind(kind)) return {};
	const copy = { title: `${m.phiraAccount.phira} · ${m.card.titles[kind]}` };
	return {
		...copy,
		robots: { index: false },
		...(await pageOg("cards", copy)),
	};
}

export default async function PhiraKindPage({
	params,
	searchParams,
}: {
	params: Promise<{ kind: string }>;
	searchParams: Promise<{
		count?: string;
		style?: string;
		filter?: string;
		chart?: string;
	}>;
}) {
	const [session, { kind }] = await Promise.all([auth(), params]);
	if (!session?.user?.id) redirect(await signInHref(`/me/phira/${kind}`));
	const userId = session.user.id;
	return withDiscordUid(userId, async () => {
		if (!isCardKind(kind)) notFound();
		const host = await getDataHost();
		const [loaded, notes] = await Promise.all([
			loadPhiraCardDesk(userId, kind),
			getNotes(host.db, userId),
		]);
		const { desk, playedCharts } = loaded;
		const q = await searchParams;
		const counted =
			kind === "b30" ||
			kind === "x30" ||
			kind === "fc30" ||
			kind === "ap30" ||
			kind === "ct30";
		const cardOrigin = cardLinkOrigin();
		if (cardOrigin) preconnect(cardOrigin, { crossOrigin: "anonymous" });

		const rawChart = Number(String(q.chart ?? "").trim());
		const initialChartId =
			Number.isInteger(rawChart) && rawChart > 0
				? rawChart
				: playedCharts[0]?.id;

		const initialBackground = knownBackground(notes.cardBackground);

		return (
			<Desk
				{...desk}
				nav={<CardNav current={kind} base="/me/phira" cardsOnly />}
			>
				<CardStage
					kind={kind}
					srcBase={`/api/phira/card/${kind}`}
					player={desk.title}
					rks={desk.rks}
					counted={counted}
					initialCount={clampCount(q.count)}
					initialFilter={kind === "b30" ? parseB30Filter(q.filter) : undefined}
					persist
					b30Analysis={
						kind === "b30" ? { on: notes.showB30Analysis !== false } : undefined
					}
					recordStats={
						counted ? { on: notes.showRecordStats !== false } : undefined
					}
					hasBackgrounds={kind !== "song"}
					initialBackground={initialBackground}
					initialBackgroundLabel={
						kind !== "song" ? backgroundLabel(initialBackground) : undefined
					}
					styles={cardStyles(kind)}
					initialStyle={parseCardStyle(
						kind,
						q.style ??
							(isStyledKind(kind) ? notes.cardStyle?.[kind] : undefined),
					)}
					phiraSong={
						kind === "song"
							? { chartId: initialChartId, played: playedCharts }
							: undefined
					}
				/>
			</Desk>
		);
	});
}
