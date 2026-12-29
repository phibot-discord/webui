import "@/app/styles/card-view.css";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { preconnect } from "react-dom";
import { auth } from "@/auth";
import { CardNav } from "@/components/CardNav";
import { CardStage } from "@/components/CardStage";
import { Desk } from "@/components/Desk";
import { GameSwitch } from "@/components/GameSwitch";
import { getMessages, signInHref } from "@/i18n/server";
import {
	cardStyles,
	isStyledKind,
	parseCardStyle,
} from "@/phi/lib/card-styles";
import { backgroundLabel, knownBackground } from "@/phi/lib/catalog";
import {
	b30AvgColorOf,
	getNotes,
	rankBandShowOf,
	rankScopeOf,
	shownB30AvgKind,
} from "@/phi/lib/notes";
import { loadCardDesk } from "@/server/card-desk";
import {
	clampCount,
	isCardKind,
	parseB30Filter,
	parseSongLevel,
} from "@/server/card-kinds";
import { getDataHost } from "@/server/data-host";
import { withDiscordUid } from "@/server/logger";
import { pageOg } from "@/server/og-meta";
import { cardLinkOrigin } from "@/server/r2-base";

export const dynamic = "force-dynamic";

export async function generateMetadata({
	params,
}: {
	params: Promise<{ kind: string }>;
}): Promise<Metadata> {
	const [{ kind }, { m }] = await Promise.all([params, getMessages()]);
	if (!isCardKind(kind)) return {};
	const copy = { title: m.card.titles[kind] };
	return {
		...copy,
		robots: { index: false },
		...(await pageOg("cards", copy)),
	};
}

export default async function KindPage({
	params,
	searchParams,
}: {
	params: Promise<{ kind: string }>;
	searchParams: Promise<{
		count?: string;
		style?: string;
		filter?: string;
		chart?: string;
		level?: string;
	}>;
}) {
	const [session, { kind }] = await Promise.all([auth(), params]);
	if (!session?.user?.id) redirect(await signInHref(`/me/${kind}`));
	const userId = session.user.id;
	return withDiscordUid(userId, async () => {
		if (!isCardKind(kind)) notFound();
		const host = await getDataHost();
		const [loaded, notes] = await Promise.all([
			loadCardDesk(host, userId),
			getNotes(host.db, userId),
		]);
		if ("gate" in loaded) return loaded.gate;
		const { desk } = loaded;

		const q = await searchParams;
		const counted =
			kind === "b30" ||
			kind === "x30" ||
			kind === "fc30" ||
			kind === "ap30" ||
			kind === "ct30";
		const tagged = counted && kind !== "ct30";
		const player = desk.title;
		const rks = desk.rks;
		const cardOrigin = cardLinkOrigin();
		if (cardOrigin) preconnect(cardOrigin, { crossOrigin: "anonymous" });

		const initialBackground = knownBackground(notes.cardBackground);

		return (
			<Desk
				{...desk}
				switcher={<GameSwitch active="phigros" kind={kind} />}
				nav={<CardNav current={kind} />}
			>
				<CardStage
					kind={kind}
					srcBase={`/api/card/${kind}`}
					player={player}
					rks={rks}
					counted={counted}
					initialCount={clampCount(q.count)}
					initialFilter={kind === "b30" ? parseB30Filter(q.filter) : undefined}
					persist
					tagProfile={
						tagged ? { on: notes.showTagAnalysis !== false } : undefined
					}
					b30Analysis={
						kind === "b30" ? { on: notes.showB30Analysis !== false } : undefined
					}
					recordStats={
						counted ? { on: notes.showRecordStats !== false } : undefined
					}
					stddevExcludeP3={
						kind === "b30" ? { on: notes.stddevExcludeP3 === true } : undefined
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
					initialPeer={kind === "b30" ? shownB30AvgKind(notes) : undefined}
					initialPeerColor={kind === "b30" ? b30AvgColorOf(notes) : undefined}
					initialRankScope={rankScopeOf(notes)}
					initialRankBandShow={rankBandShowOf(notes)}
					initialPeerWait={notes.peerWait === true}
					apiLookup={
						kind === "b30" || kind === "song"
							? { on: notes.allowApiUsage !== false }
							: undefined
					}
					song={
						kind === "song"
							? {
									chart: (q.chart ?? "").trim(),
									level: parseSongLevel(q.level),
								}
							: undefined
					}
				/>
			</Desk>
		);
	});
}
