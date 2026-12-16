"use client";

import Form from "next/form";
import { useSearchParams } from "next/navigation";
import {
	type FormEvent,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
	type RefObject,
	Suspense,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { useChartCatalog } from "@/components/ChartSearch";
import {
	ArrowRight,
	ArrowSquareOut,
	Info,
	MagnifyingGlass,
	X,
} from "@/components/icons";
import Link from "@/components/LocaleLink";
import { Announce, useHydrated } from "@/components/Tool";
import { useHeaderSession } from "@/components/useHeaderSession";
import type { Locale } from "@/i18n/config";
import type { Messages } from "@/i18n/messages";
import { useI18n } from "@/i18n/provider";
import {
	CHART_LEVELS,
	type ChartSummary,
	cellLabel,
} from "@/lib/chart-catalog";
import { localePath } from "@/lib/locale-path";
import { songPath } from "@/lib/song-path";
import { looseFold, rankSongs, type SongMatch } from "@/lib/song-search";
import { fill } from "@/phi/lib/card-i18n";

export type SongLookupInitial = {
	q: string;
	total: number;
	hits: SongMatch<ChartSummary>[];
	failed?: true;
};

export type SongLookupExample = { q: string; songs: string[] };

export type SongRow = Pick<
	ChartSummary,
	"id" | "song" | "composer" | "charts" | "gone" | "special"
>;

type Ranked = Omit<SongLookupInitial, "failed">;
type Text = Messages["songs"];

const PHIB19 = "https://www.phib19.top";
const SETTLE_MS = 400;

function songsHref(q: string): string {
	return q ? `/songs?${new URLSearchParams({ q })}` : "/songs";
}

function clip(raw: string | null, max: number): string {
	return (raw ?? "").trim().slice(0, max);
}

function replaceQuery(written: RefObject<string>, q: string, locale: Locale) {
	if (q === written.current) return;
	written.current = q;
	window.history.replaceState(null, "", localePath(songsHref(q), locale));
}

function langOf(text: string): string | undefined {
	if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return "ja";
	if (/\p{Script=Han}/u.test(text)) return "zh-CN";
	return;
}

function heading(t: Text, r: Ranked): string {
	if (!r.total) return fill(t.none, { q: r.q });
	if (r.total > r.hits.length) {
		return fill(t.countTop, { q: r.q, n: r.total, shown: r.hits.length });
	}
	return fill(r.total === 1 ? t.countOne : t.count, { q: r.q, n: r.total });
}

function sharedBy(r: Ranked): number {
	const key = looseFold(r.q);
	return r.hits.filter(
		(hit) =>
			hit.tier === 0 && hit.song.aliases?.some((a) => looseFold(a) === key),
	).length;
}

function viaLabel(t: Text, hit: SongMatch<ChartSummary>): string | undefined {
	const { tier, via } = hit;
	if (tier === 4) return fill(t.viaFuzzy, { text: via.text });
	if (via.kind === "alias") return fill(t.viaAlias, { text: via.text });
	if (via.kind === "composer") return t.viaComposer;
	if (via.kind === "id") return t.viaId;
	return;
}

function hardest(song: ChartSummary) {
	return [...CHART_LEVELS]
		.reverse()
		.find((rank) => (song.charts[rank]?.[0] ?? 0) > 0);
}

function SongQuerySync({
	maxLength,
	onUrlQ,
}: {
	maxLength: number;
	onUrlQ: (q: string) => void;
}) {
	const urlQ = clip(useSearchParams().get("q"), maxLength);
	useEffect(() => {
		onUrlQ(urlQ);
	}, [urlQ, onUrlQ]);
	return null;
}

export function SongLookup({
	initial,
	examples,
	all,
	shown,
	maxLength,
	signedIn: signedInProp,
}: {
	initial: SongLookupInitial;
	examples: SongLookupExample[];
	all: SongRow[];
	shown: number;
	maxLength: number;
	signedIn?: boolean;
}) {
	const { m, locale } = useI18n();
	const t = m.songs;
	const catalog = useChartCatalog("songs");
	const session = useHeaderSession();
	const signedIn = signedInProp ?? session.signedIn;
	const [urlQ, setUrlQ] = useState(initial.q);
	const [query, setQuery] = useState(initial.q);
	const [typed, setTyped] = useState(false);
	const [spoken, setSpoken] = useState("");
	const heard = useRef("");
	const written = useRef(initial.q);
	const wantFocus = useRef(false);
	const input = useRef<HTMLInputElement>(null);
	const resultsHeading = useRef<HTMLHeadingElement>(null);
	const ids = useId();
	const hydrated = useHydrated();
	const list = catalog.status === "ready" ? catalog.list : undefined;
	const trimmed = query.trim();

	const ranked = useMemo((): Ranked | undefined => {
		if (!trimmed) return;
		if (list) {
			const all = rankSongs(list, trimmed, { limit: list.length });
			return { q: trimmed, total: all.length, hits: all.slice(0, shown) };
		}
		if (trimmed === initial.q && !initial.failed) return initial;
		return;
	}, [list, trimmed, shown, initial]);

	const shared = ranked ? sharedBy(ranked) : 0;
	const pending =
		initial.failed && trimmed === initial.q
			? t.unavailable
			: catalog.status === "failed"
				? t.failed
				: t.loading;
	const summary = !trimmed
		? t.cleared
		: ranked
			? [
					heading(t, ranked),
					shared > 1 ? fill(t.shared, { q: ranked.q, n: shared }) : "",
				]
					.filter(Boolean)
					.join(locale === "en" ? ". " : "。")
			: pending;

	useEffect(() => {
		if (urlQ === written.current) return;
		written.current = urlQ;
		setQuery(urlQ);
	}, [urlQ]);

	useEffect(() => {
		if (trimmed === written.current) return;
		const timer = setTimeout(
			() => replaceQuery(written, trimmed, locale),
			SETTLE_MS,
		);
		return () => clearTimeout(timer);
	}, [trimmed, locale]);

	useEffect(() => {
		if (!typed) return;
		const timer = setTimeout(() => {
			const repeat = summary === heard.current;
			heard.current = "";
			setSpoken(repeat ? "" : summary);
		}, SETTLE_MS);
		return () => clearTimeout(timer);
	}, [summary, typed]);

	const focusResults = () => {
		const target = resultsHeading.current;
		if (!target) return;
		heard.current = summary;
		target.focus();
	};

	useEffect(() => {
		if (!wantFocus.current) return;
		wantFocus.current = false;
		focusResults();
	});

	const show = (q: string) => {
		setQuery(q);
		setTyped(true);
		replaceQuery(written, q.trim(), locale);
	};

	const onSubmit = (e: FormEvent<HTMLFormElement>) => {
		if (!list) return;
		e.preventDefault();
		if (!trimmed) return;
		show(query);
		focusResults();
	};

	const onExample = (e: MouseEvent<HTMLAnchorElement>, q: string) => {
		if (!list) return;
		e.preventDefault();
		show(q);
		wantFocus.current = true;
	};

	const clear = () => {
		show("");
		input.current?.focus();
	};

	const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
		if (e.key !== "Escape" || e.nativeEvent.isComposing || !query) return;
		e.preventDefault();
		clear();
	};

	const exampleList = (
		<ul className="songs-examples">
			{examples.map(({ q, songs }) => (
				<li key={q}>
					<Link
						className="songs-example"
						href={songsHref(q)}
						prefetch={false}
						onClick={(e) => onExample(e, q)}
					>
						<span className="songs-example-q" lang={langOf(q)}>
							{q}
						</span>
						{songs.length ? (
							<span className="songs-example-to">
								<ArrowRight size={16} weight="bold" aria-hidden />
								<span className="sr-only">{t.exampleFinds}</span>
								<span>{songs.join(" · ")}</span>
							</span>
						) : null}
					</Link>
				</li>
			))}
		</ul>
	);

	let body: ReactNode;
	if (!trimmed) {
		body = (
			<>
				<section className="songs-empty" aria-labelledby={`${ids}-ex`}>
					<h2 id={`${ids}-ex`}>{t.examplesTitle}</h2>
					<p>{t.examplesBody}</p>
					{exampleList}
				</section>
				{all.length ? <AllSongs songs={all} t={t} id={`${ids}-all`} /> : null}
			</>
		);
	} else if (!ranked) {
		body = (
			<p
				className={`songs-pending${catalog.status === "loading" ? "" : " is-error"}`}
			>
				{pending}
			</p>
		);
	} else {
		body = (
			<section className="songs-results" aria-labelledby={`${ids}-res`}>
				<h2 id={`${ids}-res`} ref={resultsHeading} tabIndex={-1}>
					{heading(t, ranked)}
				</h2>
				{ranked.total ? (
					<>
						{shared > 1 ? (
							<p className="songs-note">
								<Info size={18} weight="bold" aria-hidden />
								<span>{fill(t.shared, { q: ranked.q, n: shared })}</span>
							</p>
						) : null}
						<ol className="songs-list">
							{ranked.hits.map((hit, i) => (
								<li key={hit.song.id}>
									<SongHit
										hit={hit}
										id={`${ids}-${i}`}
										t={t}
										signedIn={signedIn}
									/>
								</li>
							))}
						</ol>
						{ranked.total > ranked.hits.length ? (
							<p className="songs-more">{t.refine}</p>
						) : null}
					</>
				) : (
					<>
						<p className="songs-hint">{t.noneHint}</p>
						<ProposeLink t={t} />
					</>
				)}
			</section>
		);
	}

	return (
		<>
			<Suspense fallback={null}>
				<SongQuerySync maxLength={maxLength} onUrlQ={setUrlQ} />
			</Suspense>
			<h1>{t.title}</h1>
			<p className="lede">{t.lede}</p>
			<div className="songs-layout">
				<div className="songs-main">
					<Form
						action={localePath("/songs", locale)}
						replace
						scroll={false}
						prefetch={false}
						role="search"
						className="songs-form"
						onSubmit={onSubmit}
					>
						<label className="songs-label" htmlFor={`${ids}-q`}>
							{t.label}
						</label>
						<div className="songs-row">
							<div className="songs-field">
								<input
									ref={input}
									id={`${ids}-q`}
									className="input songs-input"
									type="search"
									name="q"
									value={query}
									maxLength={maxLength}
									placeholder={t.placeholder}
									autoComplete="off"
									autoCapitalize="none"
									spellCheck={false}
									enterKeyHint="search"
									onChange={(e) => {
										setQuery(e.target.value);
										setTyped(true);
									}}
									onKeyDown={onKeyDown}
								/>
								{hydrated && query ? (
									<button
										type="button"
										className="btn btn-quiet songs-clear"
										onClick={clear}
									>
										<X size={18} weight="bold" aria-hidden />
										<span className="sr-only">{t.clear}</span>
									</button>
								) : null}
							</div>
							<button type="submit" className="btn btn-primary songs-submit">
								<MagnifyingGlass size={18} weight="bold" aria-hidden />
								{t.search}
							</button>
						</div>
					</Form>
					<Announce>{spoken}</Announce>
					{body}
				</div>
				<aside className="songs-about" aria-labelledby={`${ids}-about`}>
					<h2 id={`${ids}-about`}>{t.aboutTitle}</h2>
					<p>{t.aboutBody}</p>
					<p>{t.proposeBody}</p>
					<ProposeLink t={t} />
				</aside>
			</div>
		</>
	);
}

function AllSongs({ songs, t, id }: { songs: SongRow[]; t: Text; id: string }) {
	const levels = CHART_LEVELS.filter(
		(rank) => rank !== "SP" && songs.some((s) => s.charts[rank]),
	);
	return (
		<section className="songs-all" aria-labelledby={id}>
			<h2 id={id}>{fill(t.allTitle, { n: songs.length })}</h2>
			<p>{t.allBody}</p>
			<div className="data-scroll">
				<table className="data-table songs-all-table">
					<thead>
						<tr>
							<th scope="col">{t.allSong}</th>
							<th scope="col" className="songs-all-composer">
								{t.allComposer}
							</th>
							{levels.map((rank) => (
								<th key={rank} scope="col" className="num">
									<span className={`chart-level chart-level-${rank}`}>
										{rank}
									</span>
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{songs.map((s) => (
							<tr key={s.id}>
								<th scope="row" className="songs-all-title">
									<Link href={songPath(s.id)} prefetch={false}>
										<span lang={langOf(s.song)}>{s.song}</span>
									</Link>
									{s.gone || s.special ? (
										<span className="songs-all-gone">
											{s.gone ? t.removed : t.special}
										</span>
									) : null}
								</th>
								<td className="songs-all-composer">
									<span lang={langOf(s.composer)}>{s.composer || "—"}</span>
								</td>
								{levels.some((rank) => s.charts[rank]) ? (
									levels.map((rank) => {
										const cell = s.charts[rank];
										return (
											<td key={rank} className="num">
												{cell ? cellLabel(cell) : "—"}
											</td>
										);
									})
								) : (
									<td colSpan={levels.length} className="num">
										{CHART_LEVELS.flatMap((rank) => {
											const cell = s.charts[rank];
											return cell
												? [
														<span key={rank} className="songs-all-extra">
															<span
																className={`chart-level chart-level-${rank}`}
															>
																{rank}
															</span>
															{cellLabel(cell)}
														</span>,
													]
												: [];
										})}
									</td>
								)}
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</section>
	);
}

function ProposeLink({ t }: { t: Text }) {
	return (
		<a className="songs-out" href={PHIB19}>
			{t.proposeLink}
			<ArrowSquareOut size={16} weight="bold" aria-hidden />
		</a>
	);
}

function SongHit({
	hit,
	id,
	t,
	signedIn,
}: {
	hit: SongMatch<ChartSummary>;
	id: string;
	t: Text;
	signedIn: boolean;
}) {
	const { song, via } = hit;
	const label = viaLabel(t, hit);
	const top = hardest(song);
	const nicks = song.aliases ?? [];
	const matched = via.kind === "alias" ? via.text : undefined;
	return (
		<article className="song-hit" aria-labelledby={`${id}-t`}>
			<div className="song-hit-head">
				<h3
					id={`${id}-t`}
					className="song-hit-title"
					lang={langOf(song.song)}
					data-shared-part="title"
				>
					<Link href={songPath(song.id)} prefetch={false}>
						{song.song}
					</Link>
				</h3>
				{song.composer || label || song.gone || song.special ? (
					<p className="song-hit-meta">
						{song.composer ? (
							<span>
								<span className="sr-only">{t.composer}</span>
								<span lang={langOf(song.composer)}>{song.composer}</span>
							</span>
						) : null}
						{song.gone || song.special ? (
							<span className="song-hit-gone">
								{song.gone ? t.removed : t.special}
							</span>
						) : null}
						{label ? <span className="song-hit-via">{label}</span> : null}
					</p>
				) : null}
			</div>
			<ul className="song-hit-levels" aria-label={t.levels}>
				{CHART_LEVELS.map((rank) => {
					const cell = song.charts[rank];
					return cell ? (
						<li key={rank} className={`chart-level chart-level-${rank}`}>
							<span>{rank}</span>
							<span>{cellLabel(cell)}</span>
						</li>
					) : null;
				})}
			</ul>
			<div className="song-hit-nicks">
				<span className="song-hit-label" id={`${id}-n`} aria-hidden>
					{t.nicknames}
				</span>
				{nicks.length ? (
					<ul className="song-nicks" aria-labelledby={`${id}-n`}>
						{nicks.map((nick) => (
							<li
								key={nick}
								className={`song-nick${nick === matched ? " is-match" : ""}`}
							>
								{nick === matched ? (
									<>
										<mark lang={langOf(nick)}>{nick}</mark>
										<span className="sr-only"> {t.matched}</span>
									</>
								) : (
									<span lang={langOf(nick)}>{nick}</span>
								)}
							</li>
						))}
					</ul>
				) : (
					<p className="song-hit-none">{t.noNicknames}</p>
				)}
			</div>
			<div className="song-hit-actions">
				<Link
					className="btn btn-ghost btn-sm"
					href={songPath(song.id)}
					prefetch={false}
					aria-label={fill(t.songPageFor, { song: song.song })}
				>
					{t.songPage}
					<ArrowRight size={16} weight="bold" aria-hidden />
				</Link>
				{signedIn && top ? (
					<Link
						className="btn btn-ghost btn-sm"
						href={`/me/song?chart=${encodeURIComponent(song.id)}&level=${top}`}
						prefetch={false}
						aria-label={fill(t.cardFor, { song: song.song })}
					>
						{t.card}
						<ArrowRight size={16} weight="bold" aria-hidden />
					</Link>
				) : null}
			</div>
		</article>
	);
}
