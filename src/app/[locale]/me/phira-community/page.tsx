import "@/app/styles/bind.css";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { GameSwitch } from "@/components/GameSwitch";
import { PhiraBindPanel } from "@/components/PhiraBindPanel";
import { getMessages, localeHref, signInHref } from "@/i18n/server";
import { withDiscordUid } from "@/server/logger";
import { pageMetadata } from "@/server/og-meta";
import { getPhiraBind } from "@/server/phira-bound";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
	const { m } = await getMessages();
	return pageMetadata("cards", {
		title: m.phiraCommunity.tab,
		description: m.phiraAccount.bindLede,
		noindex: true,
	});
}

export default async function PhiraCommunityMePage() {
	const session = await auth();
	if (!session?.user?.id) redirect(await signInHref("/me/phira-community"));
	const userId = session.user.id;
	return withDiscordUid(userId, async () => {
		const existing = await getPhiraBind(userId);
		if (existing) redirect(await localeHref("/me/phira-community/b30"));
		return (
			<main id="content" className="page page-bind">
				<GameSwitch active="community" className="game-switch-bind" />
				<PhiraBindPanel redirectTo="/me/phira-community/b30" />
			</main>
		);
	});
}
