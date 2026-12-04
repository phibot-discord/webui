import "@/app/styles/manual.css";
import "@/app/styles/chart-player.css";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { ChallengePicks } from "@/components/ChallengePicks";
import { Desk } from "@/components/Desk";
import { FormTargets } from "@/components/FormTargets";
import { NearMisses } from "@/components/NearMisses";
import { PracticeList } from "@/components/PracticeList";
import { SnapshotLinks } from "@/components/SnapshotLinks";
import { TargetSuggestions } from "@/components/TargetSuggestions";
import { TargetsList } from "@/components/TargetsList";
import { signInHref } from "@/i18n/server";
import { inGameSongs } from "@/lib/chart-catalog";
import { practiceKey } from "@/lib/practice-list";
import { loadTagVotes } from "@/phi/lib/chart-tag-votes";
import { loadCardDesk } from "@/server/card-desk";
import { chartCatalog } from "@/server/charts";
import { getDataHost } from "@/server/data-host";
import { withDiscordUid } from "@/server/logger";
import { pageMetadata } from "@/server/og-meta";
import { getPracticeList } from "@/server/practice-list";
import {
	challengeView,
	formTargetsView,
	nearMissesView,
	practiceView,
	suggestionsView,
	targetSetOf,
	targetsView,
} from "@/server/save-views";
import { similarIndex } from "@/server/similar";

export const dynamic = "force-dynamic";

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("targets", { noindex: true });
}

export default async function TargetsPage() {
	const session = await auth();
	if (!session?.user?.id) redirect(await signInHref("/targets"));
	const userId = session.user.id;
	return withDiscordUid(userId, async () => {
		const host = await getDataHost();
		const [loaded, catalog, index, votes, kept] = await Promise.all([
			loadCardDesk(host, userId),
			chartCatalog(),
			similarIndex(),
			loadTagVotes().catch(() => undefined),
			getPracticeList(userId).catch(() => []),
		]);
		if ("gate" in loaded) return loaded.gate;
		const { save } = loaded.bound;
		const list = inGameSongs(catalog.list);
		const set = targetSetOf(save, list);
		const keptKeys = kept.map((k) => practiceKey(k.id, k.rank));
		return (
			<Desk {...loaded.desk}>
				<PracticeList view={practiceView(save, kept, list)} />
				<TargetsList view={targetsView(save, list, set)} kept={keptKeys} />
				<SnapshotLinks view="targets" />
				<NearMisses view={nearMissesView(save, list, set)} kept={keptKeys} />
				{votes ? (
					<FormTargets
						{...formTargetsView(save, list, votes)}
						kept={keptKeys}
					/>
				) : null}
				<TargetSuggestions
					view={suggestionsView(save, index, list)}
					kept={keptKeys}
				/>
				<ChallengePicks view={challengeView(save, list)} />
			</Desk>
		);
	});
}
