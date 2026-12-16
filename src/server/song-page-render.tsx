import "@/app/styles/songs.css";
import "@/app/styles/chart-player.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { preconnect, preload } from "react-dom";
import { sessionUserId } from "@/auth";
import { ChartPreview } from "@/components/ChartPreview";
import { ChartVersions } from "@/components/ChartVersions";
import { JsonLd } from "@/components/JsonLd";
import Link from "@/components/LocaleLink";
import { SongDownloads } from "@/components/SongDownloads";
import {
	type SongPersonalData,
	SongPersonalProvider,
	SongPersonalSections,
} from "@/components/SongPersonal";
import { SongTags } from "@/components/SongTags";
import type { YourScore } from "@/components/SongYourScores";
import { localeTag } from "@/i18n/config";
import { getMessages, signInLink } from "@/i18n/server";
import { readLink } from "@/lib/chart-player/link";
import { DARE_PARAM, dareAcc, dareGap } from "@/lib/dare";
import { chartPoints } from "@/lib/past-self";
import { songPath } from "@/lib/song-path";
import { fill } from "@/phi/lib/card-i18n";
import { loadTagVotes } from "@/phi/lib/chart-tag-votes";
import { LEVEL } from "@/phi/lib/const";
import { loadSaveHistory } from "@/phi/lib/history";
import type { Save } from "@/phi/lib/save";
import type { SaveHistory } from "@/phi/lib/save-history";
import {
	imageUrls,
	objectUrls,
	publicImageUrls,
	publicObjectUrls,
} from "@/server/asset-links";
import { loadBound } from "@/server/bound";
import { readDare } from "@/server/dare";
import { getDataHost } from "@/server/data-host";
import { songFirstPlays } from "@/server/firstplay";
import { logger } from "@/server/logger";
import { pageMetadata, songJsonLd } from "@/server/og-meta";
import {
	type PlayedChart,
	type SongFilesView,
	type SongPageView,
	songFilesView,
	songMetaView,
	songPageView,
	songSimilar,
} from "@/server/song-page";
import { songTags } from "@/server/song-tags";

export type SongSearchParams = Record<string, string | string[] | undefined>;

export function songSlugOf(raw: string): string {
	try {
		return decodeURIComponent(raw);
	} catch {
		return raw;
	}
}

function dareParamOf(search?: SongSearchParams): string | undefined {
	const raw = search?.[DARE_PARAM];
	return Array.isArray(raw) ? raw[0] : raw;
}

export async function buildSongMetadata(
	rawId: string,
	search?: SongSearchParams,
): Promise<Metadata> {
	const view = await songMetaView(songSlugOf(rawId));
	if (!view) return pageMetadata("songs", { noindex: true });
	const { locale, m } = await getMessages();
	const dare = search ? readDare(view.id, dareParamOf(search)) : undefined;
	return pageMetadata("songs", {
		path: songPath(view.id),
		title: dare
			? fill(m.dare.metaTitle, {
					name: dare.name,
					acc: dare.acc.toFixed(2),
					title: view.title,
					level: dare.rank,
				})
			: view.title,
		description: dare
			? m.dare.metaDescription
			: fill(m.songPage.description, {
					title: view.title,
					composer: view.composer || "—",
					levels: view.levels
						.map((l) => `${l.rank} ${l.label ?? l.constant.toFixed(1)}`)
						.join(locale === "en" ? ", " : "、"),
				}),
	});
}

type Viewer =
	| { state: "signed-out" }
	| { state: "unbound" }
	| { state: "ok"; save: Save; history?: SaveHistory };

type Yours =
	| { state: "signed-out" }
	| { state: "unbound" }
	| { state: "ok"; rows: YourScore[]; save: Save };

const HISTORY_POINTS = 60;

async function viewerData(): Promise<Viewer> {
	const userId = await sessionUserId();
	if (!userId) return { state: "signed-out" };
	const host = await getDataHost();
	const historyJob = host.lib
		.getBoundToken(host.rt, userId)
		.then((token) =>
			token ? loadSaveHistory(host.rt, host.db, token) : undefined,
		)
		.catch((err) => {
			logger.warn(
				`song page history: ${err instanceof Error ? err.message : err}`,
			);
			return undefined;
		});
	const got = await loadBound(host, userId, { memo: true });
	if ("error" in got) return { state: "unbound" };
	return { state: "ok", save: got.save, history: await historyJob };
}

function yourScores(view: SongPageView, viewer: Viewer): Yours {
	if (viewer.state !== "ok") return viewer;
	const { save, history } = viewer;
	const records = save.gameRecord[view.id] ?? [];
	const rows: YourScore[] = [];
	LEVEL.forEach((rank, i) => {
		const rec = records[i];
		const level = view.levels.find((l) => l.rank === rank);
		if (!rec || !(rec.score > 0) || !level) return;
		const points = chartPoints(history?.scoreHistory[view.id]?.[rank]);
		rows.push({
			rank,
			constant: level.constant,
			score: rec.score,
			acc: rec.acc,
			fc: rec.fc,
			rks: rec.rks,
			history: points
				.slice(-HISTORY_POINTS)
				.map(([t, acc]) => [t, Number(acc.toFixed(4))]),
		});
	});
	return { state: "ok", rows, save };
}

function playedIn(save: Save): PlayedChart {
	return (id, rank) => {
		const rec = save.getScore(id, rank);
		return rec && rec.score > 0
			? { score: rec.score, fc: rec.fc, acc: Number(rec.acc.toFixed(4)) }
			: undefined;
	};
}

async function filesOf(
	view: SongPageView,
	lang: Parameters<typeof songFilesView>[1],
): Promise<SongFilesView> {
	try {
		return await songFilesView(view, lang);
	} catch (err) {
		logger.warn(`song page files: ${err instanceof Error ? err.message : err}`);
		return { clips: [] };
	}
}

export async function renderSongPage(
	rawId: string,
	opts: { dynamic: boolean; search?: SongSearchParams },
) {
	const slug = songSlugOf(rawId);
	const viewerJob = opts.dynamic ? viewerData() : undefined;
	viewerJob?.catch(() => undefined);
	const [view, { m, locale }] = await Promise.all([
		Promise.all([
			opts.dynamic ? objectUrls() : publicObjectUrls(),
			opts.dynamic ? imageUrls() : publicImageUrls(),
		]).then(([links, imgLinks]) => songPageView(slug, links, imgLinks)),
		getMessages(),
	]);
	if (!view) notFound();
	if (view.jacket) {
		if (/^https?:\/\//.test(view.jacket)) {
			preconnect(new URL(view.jacket).origin, { crossOrigin: "anonymous" });
		}
		preload(view.jacket, {
			as: "image",
			fetchPriority: "high",
			crossOrigin: "anonymous",
		});
	}
	const t = m.songPage;
	const filesJob = filesOf(view, localeTag(locale));
	const yours: Yours | undefined = viewerJob
		? yourScores(view, await viewerJob)
		: undefined;
	const dareRaw = opts.dynamic ? dareParamOf(opts.search) : undefined;
	const dare = dareRaw ? readDare(view.id, dareRaw) : undefined;
	let dareNote: string | undefined;
	if (dare && yours?.state === "ok") {
		const mine = yours.rows.find((r) => r.rank === dare.rank);
		if (mine) {
			const cut = dareAcc(mine.acc);
			const gap = dareGap(dare.acc, cut);
			const best = fill(m.dare.yours, { acc: cut.toFixed(2) });
			dareNote =
				gap === 0
					? `${best} ${m.dare.even}`
					: `${best} ${fill(gap > 0 ? m.dare.ahead : m.dare.behind, {
							gap: Math.abs(gap).toFixed(2),
						})}`;
		} else {
			dareNote = m.dare.unplayed;
		}
	}
	const [similar, files, votes, signIn, firstPlays] = await Promise.all([
		view.scored
			? songSimilar(
					view,
					yours?.state === "ok" ? playedIn(yours.save) : undefined,
				)
			: {},
		filesJob,
		view.scored ? loadTagVotes().catch(() => undefined) : undefined,
		signInLink(songPath(view.id)),
		view.preview?.some((v) => v.tree === "current")
			? songFirstPlays(view.id).catch(() => [])
			: [],
	]);
	const tags = songTags(view, votes, locale);
	const top = view.levels.at(-1)?.rank ?? "IN";
	const meta = [
		[t.composer, view.composer],
		[t.illustrator, view.illustrator],
		[t.chapter, view.chapter],
		[t.bpm, view.bpm],
		[t.length, view.length],
	].filter(([, v]) => v);

	const initialPersonal: SongPersonalData | undefined = yours
		? yours.state === "ok"
			? { state: "ok", rows: yours.rows }
			: { state: yours.state, rows: [] }
		: undefined;

	const structured = await songJsonLd(view);

	return (
		<main id="content" className="page song-page">
			<JsonLd data={structured} />
			<SongPersonalProvider
				id={view.id}
				scored={view.scored}
				initial={initialPersonal}
			>
				<p className="song-back">
					<Link href="/songs" prefetch={false} data-shared-back="">
						← {t.back}
					</Link>
				</p>
				<header className="song-head" data-shared-hero="">
					{view.jacket ? (
						<a
							className="song-jacket"
							href={view.jacketFull ?? view.jacket}
							data-shared-part="art"
						>
							{/* biome-ignore lint/performance/noImgElement: R2 object, loaded straight from the public domain */}
							<img
								src={view.jacket}
								crossOrigin="anonymous"
								alt={fill(t.jacketAlt, { title: view.title })}
								width={512}
								height={270}
								fetchPriority="high"
							/>
						</a>
					) : null}
					<div className="song-id">
						<h1 data-shared-part="title">{view.title}</h1>
						{view.side ? (
							<p className="song-gone">
								{view.side === "removed"
									? fill(t.gone, { v: view.from ?? "" })
									: view.from
										? fill(t.specialFrom, { v: view.from })
										: t.special}
							</p>
						) : null}
						<dl className="song-meta">
							{meta.map(([k, v]) => (
								<div key={k}>
									<dt>{k}</dt>
									<dd>{v}</dd>
								</div>
							))}
						</dl>
						<div className="song-actions">
							<Link
								className="btn btn-primary"
								href={`/phira?song=${encodeURIComponent(view.id)}`}
								prefetch={false}
							>
								{t.phira}
							</Link>
							{view.scored ? (
								<Link
									className="btn btn-ghost"
									href={`/score?chart=${encodeURIComponent(`${view.id}:${top}`)}`}
									prefetch={false}
								>
									{t.score}
								</Link>
							) : null}
						</div>
					</div>
				</header>
				{dare ? (
					<p className="callout song-dare" role="status">
						{fill(m.dare.banner, {
							name: dare.name,
							acc: dare.acc.toFixed(2),
							status: m.dare.statuses[dare.status],
							level: dare.rank,
						})}{" "}
						{yours?.state === "ok" ? (
							dareNote
						) : yours?.state === "unbound" ? (
							<>
								{t.yoursNotBound}{" "}
								<Link href="/me" prefetch={false}>
									{m.nav.cards}
								</Link>
							</>
						) : (
							<Link
								href={
									await signInLink(
										`${songPath(view.id)}?${new URLSearchParams({ [DARE_PARAM]: dareRaw ?? "" })}`,
									)
								}
								prefetch={false}
							>
								{m.dare.signIn}
							</Link>
						)}
					</p>
				) : null}

				<section className="song-section" aria-labelledby="song-levels">
					<h2 id="song-levels">{t.levelsTitle}</h2>
					<div className="data-scroll">
						<table className="data-table song-levels">
							<thead>
								<tr>
									<th scope="col">{t.level}</th>
									<th scope="col" className="num">
										{t.constant}
									</th>
									<th scope="col" className="num">
										{t.notes}
									</th>
									<th scope="col" className="num">
										{t.kinds}
									</th>
									<th scope="col">{t.charter}</th>
								</tr>
							</thead>
							<tbody>
								{view.levels.map((l) => (
									<tr key={l.rank}>
										<th scope="row">
											<span className="song-level">
												{l.jacket ? (
													// biome-ignore lint/performance/noImgElement: R2 object, loaded straight from the public domain
													<img
														src={l.jacket}
														crossOrigin="anonymous"
														alt={fill(t.levelJacket, { level: l.rank })}
														width={64}
														height={34}
													/>
												) : null}
												<span className={`chart-level chart-level-${l.rank}`}>
													{l.rank}
												</span>
											</span>
										</th>
										<td className="num">{l.label ?? l.constant.toFixed(1)}</td>
										<td className="num">{l.notes ?? "—"}</td>
										<td className="num">
											{l.kinds
												? `${l.kinds.tap} · ${l.kinds.drag} · ${l.kinds.hold} · ${l.kinds.flick}`
												: "—"}
										</td>
										<td className="song-charter">{l.charter || "—"}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</section>

				{view.preview ? (
					<ChartPreview
						title={view.title}
						versions={view.preview}
						cover={view.jacket}
						top={top}
						constants={Object.fromEntries(
							view.levels
								.filter((l) => l.constant > 0)
								.map((l) => [l.rank, l.constant]),
						)}
						link={opts.search ? readLink(opts.search) : undefined}
						{...(firstPlays.length ? { firstPlays } : {})}
					/>
				) : null}

				{Object.keys(tags.lists).length ? (
					<SongTags lists={tags.lists} top={top} date={tags.date} />
				) : null}

				<SongPersonalSections
					id={view.id}
					scored={view.scored}
					levels={view.levels.map((l) => l.rank)}
					top={top}
					signInHref={signIn}
					similar={similar}
				/>

				{files.chapter || files.clips.length || view.files ? (
					<section className="song-section" aria-labelledby="song-files">
						<h2 id="song-files">{t.filesTitle}</h2>
						<dl className="song-files">
							{view.files ? <SongDownloads files={view.files} /> : null}
							{files.chapter ? (
								<div>
									<dt>{t.filesCollection}</dt>
									<dd>
										<ul className="song-page-nicks">
											<li>
												<Link
													className="song-nick song-file-link"
													href={`/files?view=collection&chapter=${encodeURIComponent(files.chapter.id)}`}
													prefetch={false}
												>
													{[files.chapter.label, files.chapter.name]
														.filter(Boolean)
														.join(" · ")}
												</Link>
											</li>
										</ul>
									</dd>
								</div>
							) : null}
							{files.clips.length ? (
								<div>
									<dt>{t.filesPv}</dt>
									<dd>
										<ul className="song-page-nicks">
											{files.clips.map((c) => (
												<li key={c.id}>
													<Link
														className="song-nick song-file-link"
														data-own={c.own || undefined}
														href={`/files?view=pv&v=${encodeURIComponent(c.id)}`}
														prefetch={false}
													>
														{c.title}
													</Link>
												</li>
											))}
										</ul>
										{files.clips.some((c) => !c.own) ? (
											<p className="field-hint">{t.filesPvHint}</p>
										) : null}
									</dd>
								</div>
							) : null}
						</dl>
					</section>
				) : null}

				{view.scored ? (
					<ChartVersions
						id={view.id}
						levels={view.levels}
						history={view.history}
					/>
				) : null}

				{view.aliases.length ? (
					<section className="song-section" aria-labelledby="song-nicks">
						<h2 id="song-nicks">{t.nicknames}</h2>
						<ul className="song-page-nicks">
							{view.aliases.map((a) => (
								<li key={a} className="song-nick">
									{a}
								</li>
							))}
						</ul>
					</section>
				) : null}
			</SongPersonalProvider>
		</main>
	);
}
