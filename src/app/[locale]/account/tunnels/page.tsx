import "@/app/styles/bind.css";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { TunnelsPanel } from "@/components/TunnelsPanel";
import { getMessages, signInHref } from "@/i18n/server";
import { cloudSyncCaUrl, cloudSyncReady } from "@/phi/lib/cloud-sync";
import { isTapUserId } from "@/server/auth-tickets";
import { withDiscordUid } from "@/server/logger";
import { pageMetadata } from "@/server/og-meta";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
	const { m } = await getMessages();
	return pageMetadata("account", { noindex: true, title: m.tunnels.title });
}

export default async function TunnelsPage() {
	const session = await auth();
	if (!session?.user?.id) redirect(await signInHref("/account/tunnels"));
	if (!cloudSyncReady()) notFound();
	const userId = session.user.id;
	return withDiscordUid(userId, async () => (
		<main id="content" className="page page-save">
			<TunnelsPanel discord={!isTapUserId(userId)} caUrl={cloudSyncCaUrl()} />
		</main>
	));
}
