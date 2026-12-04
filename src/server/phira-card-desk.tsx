import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { BypassCacheButton } from "@/components/BypassCacheButton";
import { GameSwitch } from "@/components/GameSwitch";
import { MoreMenu } from "@/components/MoreMenu";
import { RefreshButton } from "@/components/RefreshButton";
import { UnbindButton } from "@/components/UnbindButton";
import { getMessages, localeHref } from "@/i18n/server";
import {
	type PhiraChartOption,
	type PhiraSnapshot,
	phiraChartOptionsFromSnapshot,
	phiraProfileUrl,
} from "@/lib/phira-account";
import { displayRks } from "@/lib/player-display";
import { fill } from "@/phi/lib/card-i18n";
import type { CardKind } from "./card-kinds";
import {
	loadPhiraBound,
	type PhiraBound,
	phiraRefreshCooldownRemaining,
} from "./phira-bound";

export type PhiraDeskProps = {
	title: string;
	rks: string;
	lastSyncedIso: string | undefined;
	badge: ReactNode;
	switcher: ReactNode;
	tools: ReactNode;
};

export async function loadPhiraCardDesk(
	userId: string,
	kind: CardKind,
): Promise<{
	bound: PhiraBound;
	desk: PhiraDeskProps;
	playedCharts: PhiraChartOption[];
	snapshot: PhiraSnapshot;
}> {
	const [got, cooldown, { m }] = await Promise.all([
		loadPhiraBound(userId),
		phiraRefreshCooldownRemaining(userId),
		getMessages(),
	]);
	if ("error" in got) {
		redirect(await localeHref("/me/phira"));
	}
	const { snapshot } = got;
	return {
		bound: got,
		snapshot,
		playedCharts: phiraChartOptionsFromSnapshot(snapshot),
		desk: {
			switcher: <GameSwitch active="phira" kind={kind} />,
			title: snapshot.user.name || `Phira #${snapshot.user.id}`,
			rks: displayRks(snapshot.pool.rks || snapshot.user.rks),
			lastSyncedIso: snapshot.syncedAt,
			badge: (
				<a
					className="save-badge"
					href={phiraProfileUrl(snapshot.user.id)}
					target="_blank"
					rel="noopener noreferrer"
					title={m.phiraAccount.openProfile}
				>
					{fill(m.phiraAccount.profileLink, { id: snapshot.user.id })}
				</a>
			),
			tools: (
				<>
					<RefreshButton cooldownMs={cooldown} scope="phira" />
					<MoreMenu>
						<BypassCacheButton scope="phira" />
						<UnbindButton scope="phira" inline />
					</MoreMenu>
				</>
			),
		},
	};
}
