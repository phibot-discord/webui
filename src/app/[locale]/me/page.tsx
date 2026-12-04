import "@/app/styles/bind.css";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { BindPanel } from "@/components/BindPanel";
import { GameSwitch } from "@/components/GameSwitch";
import { getMessages, localeHref, signInHref } from "@/i18n/server";
import { cloudSyncReady } from "@/phi/lib/cloud-sync";
import { isTapUserId } from "@/server/auth-tickets";
import { getDataHost } from "@/server/data-host";
import { withDiscordUid } from "@/server/logger";
import { loadManual } from "@/server/manual";
import { pageMetadata } from "@/server/og-meta";
import { saveWaiting } from "@/server/save-relay";

export const dynamic = "force-dynamic";

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("cards", { noindex: true });
}

export default async function MePage({
	searchParams,
}: {
	searchParams: Promise<{ claim?: string }>;
}) {
	const session = await auth();
	if (!session?.user?.id) redirect(await signInHref("/me"));
	const userId = session.user.id;
	return withDiscordUid(userId, async () => {
		const host = await getDataHost();
		if (await host.lib.getToken(host.rt, userId))
			redirect(await localeHref("/me/b30"));
		if (await loadManual(host.db, userId))
			redirect(await localeHref("/me/b30"));
		if ((await searchParams).claim !== "none" && (await saveWaiting(userId))) {
			const { locale } = await getMessages();
			redirect(`/api/bind/cloud-sync/visit?locale=${locale}`);
		}
		return (
			<main id="content" className="page page-bind">
				<GameSwitch active="phigros" className="game-switch-bind" />
				<BindPanel saveRelay={cloudSyncReady() && !isTapUserId(userId)} />
			</main>
		);
	});
}
