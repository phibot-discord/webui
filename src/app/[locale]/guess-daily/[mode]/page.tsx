import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EarGame } from "@/components/EarGame";
import { GuessArchiveNav } from "@/components/GuessArchiveNav";
import { GuessGame } from "@/components/GuessGame";
import { JsonLd } from "@/components/JsonLd";
import Link from "@/components/LocaleLink";
import { formatDay } from "@/i18n/datetime";
import { getMessages, signInLink } from "@/i18n/server";
import { dailyId, dayKey } from "@/lib/guess";
import { guessHref } from "@/lib/guess-view";
import { fill } from "@/phi/lib/card-i18n";
import { pageJsonLd, pageMetadata } from "@/server/og-meta";

export const dynamic = "force-static";
export const revalidate = 60;

export function generateStaticParams() {
	return [{ mode: "jacket" }, { mode: "ear" }];
}

export async function generateMetadata({
	params,
}: {
	params: Promise<{ mode: string }>;
}): Promise<Metadata> {
	const [{ mode }, { m }] = await Promise.all([params, getMessages()]);
	return pageMetadata("guess", {
		path: "/guess",
		...(mode === "ear" ? { description: m.guess.earLede } : {}),
	});
}

export default async function GuessDailyPage({
	params,
}: {
	params: Promise<{ mode: string }>;
}) {
	const { mode } = await params;
	if (mode !== "jacket" && mode !== "ear") notFound();
	const byEar = mode === "ear";
	const today = dayKey();
	const puzzle = dailyId(today);
	const { m, locale } = await getMessages();
	const t = m.guess;
	const label = fill(byEar ? t.earDailyOf : t.dailyOf, {
		date: formatDay(today, locale),
	});
	const boardTitle = t.boardTitle;
	const signInHref = await signInLink(
		byEar ? guessHref("ear", true) : "/guess",
	);
	const structured = await pageJsonLd("guess", {
		path: "/guess",
		type: "WebApplication",
		description: byEar ? t.earLede : t.lede,
	});
	return (
		<main id="content" className="page guess-page">
			<JsonLd data={structured} />
			<h1>{t.title}</h1>
			<p className="lede">{byEar ? t.earLede : t.lede}</p>
			<nav className="files-views guess-games" aria-label={t.gameLabel}>
				<ul>
					<li>
						<Link
							href={guessHref("jacket", true)}
							prefetch={false}
							aria-current={byEar ? undefined : "true"}
						>
							{t.picture}
						</Link>
					</li>
					<li>
						<Link
							href={guessHref("ear", true)}
							prefetch={false}
							aria-current={byEar ? "true" : undefined}
						>
							{t.ear}
						</Link>
					</li>
				</ul>
			</nav>
			<nav className="files-views guess-modes" aria-label={t.modeLabel}>
				<ul>
					<li>
						<Link
							href={guessHref(mode, true)}
							prefetch={false}
							aria-current="page"
						>
							{t.daily}
						</Link>
					</li>
					<li>
						<Link href={guessHref(mode, false)} prefetch={false}>
							{t.practice}
						</Link>
					</li>
				</ul>
			</nav>
			<GuessArchiveNav game={mode} day={today} today={today} />
			{byEar ? (
				<EarGame
					key={puzzle}
					puzzle={puzzle}
					daily
					live
					label={label}
					boardTitle={boardTitle}
					signedIn={false}
					signInHref={signInHref}
				/>
			) : (
				<GuessGame
					key={puzzle}
					puzzle={puzzle}
					daily
					live
					label={label}
					boardTitle={boardTitle}
					signedIn={false}
					signInHref={signInHref}
				/>
			)}
			<section className="song-section guess-how" aria-labelledby="guess-how">
				<h2 id="guess-how">{t.howTitle}</h2>
				<ul>
					{(byEar ? t.earHow : t.how).map((line) => (
						<li key={line}>{line}</li>
					))}
				</ul>
			</section>
		</main>
	);
}
