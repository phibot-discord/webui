import "@/app/styles/manual.css";
import "@/app/styles/simulate.css";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Desk } from "@/components/Desk";
import { SongSimulation } from "@/components/SongSimulation";
import { signInHref } from "@/i18n/server";
import { practiceKey, practiceReached } from "@/lib/practice-list";
import { loadCardDesk } from "@/server/card-desk";
import { getDataHost } from "@/server/data-host";
import { withDiscordUid } from "@/server/logger";
import { pageMetadata } from "@/server/og-meta";
import { getPracticeList } from "@/server/practice-list";
import { simBaseOf } from "@/server/simulation";

export const dynamic = "force-dynamic";

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("simulate", { noindex: true });
}

export default async function SimulatePage({
	searchParams,
}: {
	searchParams: Promise<{ from?: string }>;
}) {
	const session = await auth();
	if (!session?.user?.id) redirect(await signInHref("/simulate"));
	const userId = session.user.id;
	return withDiscordUid(userId, async () => {
		const host = await getDataHost();
		const [loaded, kept, q] = await Promise.all([
			loadCardDesk(host, userId),
			getPracticeList(userId).catch(() => []),
			searchParams,
		]);
		if ("gate" in loaded) return loaded.gate;
		const got = simBaseOf(loaded.bound);
		const records = new Map(
			loaded.bound.save
				.getRecord()
				.map((r) => [practiceKey(r.id, r.rank), r] as const),
		);
		const practiceGoals = kept
			.filter(
				(item) =>
					(item.goal === "ap" || (item.goal === "acc" && item.value != null)) &&
					!practiceReached(item, records.get(practiceKey(item.id, item.rank))),
			)
			.map((item) => ({
				id: item.id,
				rank: item.rank,
				acc: item.goal === "ap" ? "100" : (item.value ?? 100).toFixed(2),
				...(item.goal === "ap" ? { score: "1000000" } : {}),
			}));
		return (
			<Desk {...loaded.desk}>
				<SongSimulation
					userId={userId}
					playerId={got.playerId}
					initial={got.base}
					practiceGoals={practiceGoals}
					autoLoadPractice={q.from === "practice"}
				/>
			</Desk>
		);
	});
}
