import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { BypassCacheButton } from "@/components/BypassCacheButton";
import { GameSwitch } from "@/components/GameSwitch";
import { MoreMenu } from "@/components/MoreMenu";
import { RefreshButton } from "@/components/RefreshButton";
import { TimedText } from "@/components/SyncTime";
import { UnbindButton } from "@/components/UnbindButton";
import { getMessages, localeHref } from "@/i18n/server";
import { phiraProfileUrl } from "@/lib/phira-account";
import {
	buildCommunityManualItems,
	type CommunityManualItem,
	type CommunitySnapshot,
	computeCommunityPool,
	type PhiraCommunityKind,
	resolveCommunityEntries,
	type SuonasiCatalog,
	suonasiLegacyCoverStem,
} from "@/lib/phira-community";
import { displayRks } from "@/lib/player-display";
import { fill } from "@/phi/lib/card-i18n";
import { getPhiraBind, loadPhiraSummary } from "./phira-bound";
import {
	communityRefreshCooldownRemaining,
	getCommunityManualStore,
	getCommunitySnapshot,
} from "./phira-community-bound";
import {
	fetchSuonasiCatalog,
	SuonasiApiError,
	suonasiLegacyCoverR2Key,
} from "./suonasi-api";
import { phiraCachePublicUrl } from "./suonasi-offline-packs";

export type CommunityDeskProps = {
	title: string;
	rks?: string;
	lastSyncedIso?: string;
	badge: ReactNode;
	switcher: ReactNode;
	note?: ReactNode;
	tools?: ReactNode;
};

export type LoadedCommunityDesk =
	| {
			desk: CommunityDeskProps;
			needsSync: boolean;
			catalog: SuonasiCatalog;
			snapshot: CommunitySnapshot | null;
			manualItems: CommunityManualItem[];
			onlineChartCount: number;
	  }
	| {
			desk: CommunityDeskProps;
			catalogError: "suonasi_not_configured" | "suonasi_unavailable";
	  };

export async function loadCommunityCardDesk(
	userId: string,
	kind: PhiraCommunityKind,
): Promise<LoadedCommunityDesk> {
	const bind = await getPhiraBind(userId);
	if (!bind) {
		redirect(await localeHref("/me/phira-community"));
	}

	const [catalogRes, snapshot, manual, summary, cooldown, { m }] =
		await Promise.all([
			fetchSuonasiCatalog().catch((err) => err as unknown),
			getCommunitySnapshot(userId, bind.phiraId),
			getCommunityManualStore(userId, bind.phiraId),
			loadPhiraSummary(userId),
			communityRefreshCooldownRemaining(userId),
			getMessages(),
		]);

	const title =
		snapshot?.user.name || summary?.name || `Phira #${bind.phiraId}`;
	const profileBadge = (
		<a
			className="save-badge"
			href={phiraProfileUrl(bind.phiraId)}
			target="_blank"
			rel="noopener noreferrer"
			title={m.phiraAccount.openProfile}
		>
			{fill(m.phiraAccount.profileLink, { id: bind.phiraId })}
		</a>
	);

	if (catalogRes instanceof Error) {
		const code =
			catalogRes instanceof SuonasiApiError &&
			catalogRes.code === "not_configured"
				? "suonasi_not_configured"
				: "suonasi_unavailable";
		return {
			catalogError: code,
			desk: {
				switcher: <GameSwitch active="community" kind={kind} />,
				title,
				badge: profileBadge,
			},
		};
	}

	const catalog = catalogRes as SuonasiCatalog;
	const chartById = new Map(catalog.charts.map((c) => [c.id, c]));
	const manualItems = buildCommunityManualItems(
		catalog,
		bind.phiraId,
		manual,
		snapshot,
	).map((item) => {
		if (item.online) return item;
		const rawCover = chartById.get(item.id)?.coverUrl;
		const legacyStem = suonasiLegacyCoverStem(rawCover);
		if (legacyStem) {
			const direct = phiraCachePublicUrl(suonasiLegacyCoverR2Key(legacyStem));
			if (direct) return { ...item, coverSrc: direct };
		}
		return item;
	});
	const onlineChartCount = catalog.charts.filter(
		(c) => !c.isOffline && (c.difficulty ?? 0) > 0,
	).length;

	let rksText: string | undefined;
	if (snapshot) {
		const entries = resolveCommunityEntries(catalog, snapshot, manual);
		rksText = displayRks(computeCommunityPool(entries).rks);
	}

	return {
		needsSync: snapshot === null,
		catalog,
		snapshot,
		manualItems,
		onlineChartCount,
		desk: {
			switcher: <GameSwitch active="community" kind={kind} />,
			title,
			rks: rksText,
			lastSyncedIso: snapshot?.syncedAt,
			badge: (
				<>
					{profileBadge}
					{catalog.version ? (
						<span className="save-badge save-badge-muted">
							Suonasi {catalog.version}
						</span>
					) : null}
				</>
			),
			note: catalog.stale ? (
				<TimedText text={m.phiraCommunity.savedTable} iso={catalog.fetchedAt} />
			) : undefined,
			tools: (
				<>
					<RefreshButton cooldownMs={cooldown} scope="community" />
					<MoreMenu>
						<BypassCacheButton scope="community" />
						<UnbindButton scope="phira" inline />
					</MoreMenu>
				</>
			),
		},
	};
}
