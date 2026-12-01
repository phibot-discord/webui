import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { DeviceSetup } from "@/components/DeviceSetup";
import { getMessages, signInHref } from "@/i18n/server";
import { cloudSyncCaUrl, cloudSyncReady } from "@/phi/lib/cloud-sync";
import { isTapUserId } from "@/server/auth-tickets";
import { withDiscordUid } from "@/server/logger";
import { pageMetadata } from "@/server/og-meta";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
	const { m } = await getMessages();
	return pageMetadata("account", { noindex: true, title: m.device.title });
}

export default async function DevicePage() {
	const session = await auth();
	if (!session?.user?.id) redirect(await signInHref("/account/device"));
	if (!cloudSyncReady()) notFound();
	const userId = session.user.id;
	return withDiscordUid(userId, async () => (
		<main id="content" className="page page-bind">
			<DeviceSetup discord={!isTapUserId(userId)} caUrl={cloudSyncCaUrl()} />
		</main>
	));
}
