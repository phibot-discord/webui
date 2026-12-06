import "@/app/styles/card-view.css";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { preconnect } from "react-dom";
import { auth } from "@/auth";
import { CardNav } from "@/components/CardNav";
import { CardStage } from "@/components/CardStage";
import { CommunityOfflineAccordion } from "@/components/CommunityOfflineAccordion";
import { CommunitySyncGate } from "@/components/CommunitySyncGate";
import { Desk } from "@/components/Desk";
import { getMessages, signInHref } from "@/i18n/server";
import {
	isPhiraCommunityKind,
	PHIRA_COMMUNITY_KINDS,
} from "@/lib/phira-community";
import {
	cardStyles,
	isStyledKind,
	parseCardStyle,
} from "@/phi/lib/card-styles";
import { backgroundLabel, knownBackground } from "@/phi/lib/catalog";
import { getNotes } from "@/phi/lib/notes";
import { clampCount, parseB30Filter } from "@/server/card-kinds";
import { getDataHost } from "@/server/data-host";
import { withDiscordUid } from "@/server/logger";
import { pageOg } from "@/server/og-meta";
import { loadCommunityCardDesk } from "@/server/phira-community-desk";
import { cardLinkOrigin } from "@/server/r2-base";

export const dynamic = "force-dynamic";

export async function generateMetadata({
	params,
}: {
	params: Promise<{ kind: string }>;
}): Promise<Metadata> {
	const [{ kind }, { m }] = await Promise.all([params, getMessages()]);
	if (!isPhiraCommunityKind(kind)) return {};
	const copy = { title: `${m.phiraCommunity.tab} · ${m.card.titles[kind]}` };
	return {
		...copy,
		robots: { index: false },
		...(await pageOg("cards", copy)),
	};
}

export default async function PhiraCommunityKindPage({
	params,
	searchParams,
}: {
	params: Promise<{ kind: string }>;
	searchParams: Promise<{
		count?: string;
		style?: string;
		filter?: string;
	}>;
}) {
	const [session, { kind }] = await Promise.all([auth(), params]);
	if (!session?.user?.id) {
		redirect(await signInHref(`/me/phira-community/${kind}`));
	}
	const userId = session.user.id;
	return withDiscordUid(userId, async () => {
		if (!isPhiraCommunityKind(kind)) notFound();
		const host = await getDataHost();
		const [loaded, notes, { m }] = await Promise.all([
			loadCommunityCardDesk(userId, kind),
			getNotes(host.db, userId),
			getMessages(),
		]);

		if ("catalogError" in loaded) {
			return (
				<Desk
					{...loaded.desk}
					nav={
						<CardNav
							current={kind}
							base="/me/phira-community"
							kinds={PHIRA_COMMUNITY_KINDS}
						/>
					}
				>
					<div className="card-empty" role="alert">
						<h2>{m.phiraCommunity.unavailableTitle}</h2>
						<p>{m.errors[loaded.catalogError]}</p>
					</div>
				</Desk>
			);
		}

		const { desk, needsSync, offlineItems, onlineChartCount } = loaded;
		const q = await searchParams;
		const cardOrigin = cardLinkOrigin();
		if (cardOrigin) preconnect(cardOrigin, { crossOrigin: "anonymous" });

		const initialBackground = knownBackground(notes.cardBackground);

		return (
			<Desk
				{...desk}
				nav={
					<CardNav
						current={kind}
						base="/me/phira-community"
						kinds={PHIRA_COMMUNITY_KINDS}
					/>
				}
			>
				<CommunityOfflineAccordion items={offlineItems} />
				{needsSync ? (
					<CommunitySyncGate onlineChartCount={onlineChartCount} />
				) : (
					<CardStage
						kind={kind}
						srcBase={`/api/phira-community/card/${kind}`}
						player={desk.title}
						rks={desk.rks ?? "0.0000"}
						counted
						initialCount={clampCount(q.count)}
						initialFilter={
							kind === "b30" ? parseB30Filter(q.filter) : undefined
						}
						persist
						b30Analysis={
							kind === "b30"
								? { on: notes.showB30Analysis !== false }
								: undefined
						}
						recordStats={{ on: notes.showRecordStats !== false }}
						stddevExcludeP3={
							kind === "b30"
								? { on: notes.stddevExcludeP3 === true }
								: undefined
						}
						hasBackgrounds
						initialBackground={initialBackground}
						initialBackgroundLabel={backgroundLabel(initialBackground)}
						styles={cardStyles(kind)}
						initialStyle={parseCardStyle(
							kind,
							q.style ??
								(isStyledKind(kind) ? notes.cardStyle?.[kind] : undefined),
						)}
					/>
				)}
			</Desk>
		);
	});
}
