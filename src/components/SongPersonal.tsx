"use client";

import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";
import Link from "@/components/LocaleLink";
import { RankCurve } from "@/components/RankCurve";
import { SimilarCharts } from "@/components/SimilarCharts";
import { SongYourScores, type YourScore } from "@/components/SongYourScores";
import { useHeaderSession } from "@/components/useHeaderSession";
import { useI18n } from "@/i18n/provider";
import type { ChartStatus } from "@/lib/chart-status";
import type { SimilarRow } from "@/server/song-page";

export type SongPersonalData = {
	state: "signed-out" | "unbound" | "ok";
	rows: YourScore[];
	similarPlayed?: Record<string, { status: ChartStatus; acc: number }>;
	practiceRanks?: string[];
};

const EMPTY: SongPersonalData = { state: "signed-out", rows: [] };
const SongPersonalCtx = createContext<SongPersonalData>(EMPTY);

export function SongPersonalProvider({
	id,
	scored,
	initial,
	children,
}: {
	id: string;
	scored: boolean;
	initial?: SongPersonalData;
	children: ReactNode;
}) {
	const session = useHeaderSession();
	const [loaded, setLoaded] = useState<SongPersonalData | undefined>(initial);

	useEffect(() => {
		if (initial || !scored || !session.signedIn) return;
		const ac = new AbortController();
		fetch(`/api/me/song?id=${encodeURIComponent(id)}`, { signal: ac.signal })
			.then(async (res) => {
				if (!res.ok) return;
				const body = (await res.json()) as {
					state?: "unbound" | "ok";
					rows?: YourScore[];
					similarPlayed?: Record<string, { status: ChartStatus; acc: number }>;
					practiceRanks?: string[];
				};
				if (ac.signal.aborted) return;
				if (body.state === "unbound") {
					setLoaded({ state: "unbound", rows: [] });
				} else if (body.state === "ok") {
					setLoaded({
						state: "ok",
						rows: Array.isArray(body.rows) ? body.rows : [],
						similarPlayed: body.similarPlayed,
						practiceRanks: Array.isArray(body.practiceRanks)
							? body.practiceRanks
							: [],
					});
				}
			})
			.catch(() => undefined);
		return () => ac.abort();
	}, [id, scored, initial, session.signedIn]);

	const value = initial ?? (session.signedIn ? (loaded ?? EMPTY) : EMPTY);
	return (
		<SongPersonalCtx.Provider value={value}>
			{children}
		</SongPersonalCtx.Provider>
	);
}

export function SongCardAction({
	id,
	top,
	label,
}: {
	id: string;
	top: string;
	label: string;
}) {
	const personal = useContext(SongPersonalCtx);
	if (personal.state !== "ok") return null;
	return (
		<Link
			className="btn btn-ghost btn-sm"
			href={`/me/song?chart=${encodeURIComponent(id)}&level=${top}`}
			prefetch={false}
		>
			{label}
		</Link>
	);
}

export function SongPersonalSections({
	id,
	scored,
	levels,
	top,
	signInHref,
	similar,
}: {
	id: string;
	scored: boolean;
	levels: string[];
	top: string;
	signInHref: string;
	similar: Record<string, SimilarRow[]>;
}) {
	const { m } = useI18n();
	const t = m.songPage;
	const personal = useContext(SongPersonalCtx);

	const mine = useMemo(
		() =>
			personal.state === "ok"
				? Object.fromEntries(personal.rows.map((r) => [r.rank, r.acc]))
				: {},
		[personal],
	);

	const mergedSimilar = useMemo(() => {
		const played = personal.similarPlayed;
		if (!played || personal.state !== "ok") return similar;
		const out: Record<string, SimilarRow[]> = {};
		for (const [rank, rows] of Object.entries(similar)) {
			out[rank] = rows.map((r) => {
				const hit = played[`${r.id}:${r.rank}`];
				return hit ? { ...r, status: hit.status, acc: hit.acc } : r;
			});
		}
		return out;
	}, [similar, personal]);

	return (
		<>
			{scored ? (
				<>
					<section className="song-section" aria-labelledby="song-yours">
						<div className="song-section-head">
							<h2 id="song-yours">{t.yoursTitle}</h2>
							<SongCardAction id={id} top={top} label={t.songCard} />
						</div>
						<div className="song-yours-body">
							{personal.state === "signed-out" ? (
								<p className="callout">
									{t.yoursSignedOut}{" "}
									<Link href={signInHref} prefetch={false}>
										{t.signIn}
									</Link>
								</p>
							) : personal.state === "unbound" ? (
								<p className="callout">
									{t.yoursNotBound}{" "}
									<Link href="/me" prefetch={false}>
										{m.nav.cards}
									</Link>
								</p>
							) : personal.rows.length ? (
								<SongYourScores
									id={id}
									rows={personal.rows}
									practiceRanks={personal.practiceRanks}
								/>
							) : (
								<p className="callout">{t.yoursNone}</p>
							)}
						</div>
					</section>

					<RankCurve
						signIn={personal.state === "signed-out" ? signInHref : undefined}
						id={id}
						levels={levels}
						top={top}
						mine={mine}
					/>
				</>
			) : null}

			{Object.keys(mergedSimilar).length ? (
				<SimilarCharts
					lists={mergedSimilar}
					top={top}
					signedIn={personal.state === "ok"}
				/>
			) : null}
		</>
	);
}
