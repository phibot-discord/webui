import "@/app/styles/manual.css";
import "@/app/styles/simulate.css";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { ManualScores } from "@/components/ManualScores";
import { localeHref, signInHref } from "@/i18n/server";
import { getInfo } from "@/phi/lib/get-info";
import { getDataHost } from "@/server/data-host";
import { withDiscordUid } from "@/server/logger";
import { loadManual } from "@/server/manual";
import { pageMetadata } from "@/server/og-meta";
import { loadSaveEditView } from "@/server/save-edits";
import { ensureSongInfo } from "@/server/song-info";

export const dynamic = "force-dynamic";

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("manual", { noindex: true });
}

export default async function ManualPage() {
	const session = await auth();
	if (!session?.user?.id) redirect(await signInHref("/me/manual"));
	const userId = session.user.id;
	const name = session.user.name?.trim() || "";
	return withDiscordUid(userId, async () => {
		const host = await getDataHost();
		if (await host.lib.getToken(host.rt, userId)) {
			const view = await loadSaveEditView(userId);
			if ("error" in view) redirect(await localeHref("/me/b30"));
			return (
				<main id="content" className="page manual-page">
					<ManualScores
						initial={null}
						defaultName={name}
						synced={view.synced}
						edits={view.edits}
					/>
				</main>
			);
		}
		const [data] = await Promise.all([
			loadManual(host.db, userId),
			ensureSongInfo().catch(() => undefined),
		]);
		return (
			<main id="content" className="page manual-page">
				<ManualScores
					initial={data ?? null}
					defaultName={name}
					avatars={getInfo.avatarid}
				/>
			</main>
		);
	});
}
