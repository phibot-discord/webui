"use client";

import { type FormEvent, useId, useState } from "react";
import { ArrowSquareOut, MagnifyingGlass, X } from "@/components/icons";
import { SteadyButton } from "@/components/Tool";
import { useI18n } from "@/i18n/provider";
import { type PhiraChartOption, phiraChartUrl } from "@/lib/phira-account";
import { fill } from "@/phi/lib/card-i18n";

export function PhiraSongPicker({
	played,
	chartId,
	onPick,
}: {
	played: PhiraChartOption[];
	chartId?: number;
	onPick: (chart: PhiraChartOption) => void;
}) {
	const { m } = useI18n();
	const t = m.phiraAccount;
	const labelId = useId();
	const inputId = useId();
	const [query, setQuery] = useState("");
	const [searching, setSearching] = useState(false);
	const [results, setResults] = useState<PhiraChartOption[] | null>(null);
	const [pickedExtra, setPickedExtra] = useState<PhiraChartOption | null>(null);
	const [error, setError] = useState<string>();

	const current =
		(chartId != null
			? (played.find((c) => c.id === chartId) ??
				results?.find((c) => c.id === chartId) ??
				(pickedExtra?.id === chartId ? pickedExtra : undefined))
			: undefined) ?? undefined;

	async function onSearch(e: FormEvent) {
		e.preventDefault();
		const q = query.trim();
		if (!q || searching) return;
		setError(undefined);
		setSearching(true);
		try {
			const res = await fetch(`/api/phira/charts?q=${encodeURIComponent(q)}`, {
				cache: "no-store",
			});
			const body = (await res.json().catch(() => ({}))) as {
				charts?: PhiraChartOption[];
				error?: string;
			};
			if (!res.ok) {
				setError(body.error || t.songSearchFailed);
				setResults([]);
				return;
			}
			setResults(Array.isArray(body.charts) ? body.charts : []);
		} catch {
			setError(t.songSearchFailed);
			setResults([]);
		} finally {
			setSearching(false);
		}
	}

	function select(option: PhiraChartOption) {
		setPickedExtra(option);
		setResults(null);
		setError(undefined);
		onPick(option);
	}

	const listToShow = results ?? played.slice(0, 18);

	return (
		<section className="song-pick phira-song-pick" aria-labelledby={labelId}>
			<form
				className="song-pick-search phira-song-search"
				onSubmit={(e) => void onSearch(e)}
			>
				<label className="opt-label" id={labelId} htmlFor={inputId}>
					{t.songSearchLabel}
				</label>
				<div className="phira-song-search-row">
					<div className="phira-bind-input-wrap">
						<MagnifyingGlass
							className="phira-bind-search-icon"
							size={18}
							aria-hidden
						/>
						<input
							id={inputId}
							className="input phira-bind-input"
							type="search"
							value={query}
							onChange={(e) => {
								setQuery(e.target.value);
								if (!e.target.value.trim()) {
									setResults(null);
									setError(undefined);
								}
							}}
							placeholder={t.songSearchPlaceholder}
							autoComplete="off"
						/>
					</div>
					<SteadyButton
						type="submit"
						className="btn-ghost"
						aria-disabled={searching || !query.trim() || undefined}
						aria-busy={searching || undefined}
						labels={[t.search, t.searching]}
					>
						{searching ? t.searching : t.search}
					</SteadyButton>
					{results !== null ? (
						<button
							type="button"
							className="btn btn-quiet btn-sm"
							aria-label={m.score.clearChart}
							onClick={() => {
								setQuery("");
								setResults(null);
								setError(undefined);
							}}
						>
							<X size={16} aria-hidden />
						</button>
					) : null}
				</div>
			</form>

			{current ? (
				<div className="song-pick-current phira-song-current">
					<div className="song-pick-id">
						<div className="phira-song-title-line">
							<span
								className={`phira-lv-pill is-${current.rank.toLowerCase()}`}
							>
								{current.rank} {current.difficulty.toFixed(1)}
							</span>
							<p className="song-pick-title">{current.name}</p>
						</div>
						<p className="song-pick-composer">
							{[current.composer, current.charter].filter(Boolean).join(" · ")}
						</p>
					</div>
					<a
						className="btn btn-ghost btn-sm"
						href={phiraChartUrl(current.id)}
						target="_blank"
						rel="noopener noreferrer"
					>
						{fill(t.songChartLink, { id: current.id })}
						<ArrowSquareOut size={14} aria-hidden />
					</a>
				</div>
			) : null}

			{error ? (
				<p className="field-error" role="alert">
					{error}
				</p>
			) : null}

			{results !== null && !results.length && !error ? (
				<p className="phira-song-empty" role="status">
					{t.songNoResults}
				</p>
			) : null}

			{listToShow.length > 0 ? (
				<div className="phira-song-list-wrap">
					<p className="opt-label">
						{results !== null ? t.songSearchResults : t.songPlayed}
					</p>
					<ul className="phira-song-grid">
						{listToShow.map((item) => {
							const active = item.id === chartId;
							return (
								<li key={item.id}>
									<button
										type="button"
										className={`phira-song-chip${active ? " is-active" : ""}`}
										aria-pressed={active}
										onClick={() => select(item)}
									>
										<span
											className={`phira-lv-pill is-${item.rank.toLowerCase()}`}
										>
											{item.rank} {item.difficulty.toFixed(1)}
										</span>
										<span className="phira-song-chip-main">
											<span className="phira-song-chip-name">{item.name}</span>
											<span className="phira-song-chip-sub">
												{item.acc != null
													? `${item.acc.toFixed(2)}%`
													: item.charter || `#${item.id}`}
												{item.inPool
													? ` · ${item.inPool === "best" ? t.poolBest : t.poolRecent}`
													: ""}
											</span>
										</span>
									</button>
								</li>
							);
						})}
					</ul>
				</div>
			) : null}
		</section>
	);
}
