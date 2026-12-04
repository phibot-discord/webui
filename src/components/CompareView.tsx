"use client";

import { useId, useMemo, useState } from "react";
import { DownloadSimple } from "@/components/icons";
import Link from "@/components/LocaleLink";
import { SegRadio } from "@/components/SegRadio";
import { useI18n } from "@/i18n/provider";
import { saveBlob } from "@/lib/apk-version";
import { challengeTier } from "@/lib/badge";
import type { CompareRecord, CompareResult, CompareSide } from "@/lib/compare";
import { DARE_DAYS } from "@/lib/dare";
import { localePath } from "@/lib/locale-path";
import { SITE_ORIGIN } from "@/lib/site";
import { songPath } from "@/lib/song-path";
import { fill } from "@/phi/lib/card-i18n";

const STEP = 40;
type Filter = "all" | "a" | "b";
type LevelFilter = "ALL" | "EZ" | "HD" | "IN" | "AT";
type SortKind = "gap" | "closest" | "constant";
const LEVEL_FILTERS: readonly LevelFilter[] = ["ALL", "EZ", "HD", "IN", "AT"];
const SORT_KINDS: readonly SortKind[] = ["gap", "closest", "constant"];
const FONT = "system-ui, sans-serif";

async function drawComparePicture(opts: {
	a: ComparePlayer;
	b: ComparePlayer;
	result: CompareResult;
	nameOf: (id: string) => string;
	title: string;
	summary: string;
	mark: string;
	cols: {
		level: string;
		played: string;
		clear: string;
		fc: string;
		ap: string;
	};
}): Promise<Blob | null> {
	const { a, b, result, nameOf } = opts;
	const topRows = result.both.slice(0, 10);
	const W = 1200;
	const PAD = 40;
	const rowH = 38;
	const tallyTop = 186;
	const h2hTop = tallyTop + 44 + result.tallies.length * 36 + 44;
	const H = h2hTop + 48 + Math.max(1, topRows.length) * rowH + 64;
	const canvas = document.createElement("canvas");
	canvas.width = W;
	canvas.height = H;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;

	ctx.fillStyle = "#14161a";
	ctx.fillRect(0, 0, W, H);

	ctx.fillStyle = "#ffffff";
	ctx.font = `bold 34px ${FONT}`;
	ctx.textAlign = "left";
	ctx.textBaseline = "alphabetic";
	ctx.fillText(opts.title, PAD, 56, W - PAD * 2);

	const delta = a.rks != null && b.rks != null ? a.rks - b.rks : null;
	ctx.fillStyle = "#1d2026";
	ctx.fillRect(PAD, 78, W - PAD * 2, 82);
	ctx.fillStyle = "#ffffff";
	ctx.font = `bold 24px ${FONT}`;
	ctx.fillText(a.name, PAD + 20, 112, 420);
	ctx.fillStyle = "#9aa4b2";
	ctx.font = `20px ${FONT}`;
	ctx.fillText(`RKS ${a.rks?.toFixed(4) ?? "—"}`, PAD + 20, 144, 420);

	ctx.textAlign = "center";
	ctx.fillStyle = "#4fc3f7";
	ctx.font = `bold 26px ${FONT}`;
	ctx.fillText(
		delta != null
			? `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${Math.abs(delta).toFixed(4)}`
			: "vs",
		W / 2,
		128,
		200,
	);

	ctx.textAlign = "right";
	ctx.fillStyle = "#ffffff";
	ctx.font = `bold 24px ${FONT}`;
	ctx.fillText(b.name, W - PAD - 20, 112, 420);
	ctx.fillStyle = "#9aa4b2";
	ctx.font = `20px ${FONT}`;
	ctx.fillText(`RKS ${b.rks?.toFixed(4) ?? "—"}`, W - PAD - 20, 144, 420);

	const colsX = [PAD + 16, PAD + 240, PAD + 480, PAD + 740, PAD + 980];
	ctx.textAlign = "left";
	ctx.fillStyle = "#9aa4b2";
	ctx.font = `bold 18px ${FONT}`;
	ctx.fillText(opts.cols.level, colsX[0]!, tallyTop);
	ctx.fillText(opts.cols.played, colsX[1]!, tallyTop);
	ctx.fillText(opts.cols.clear, colsX[2]!, tallyTop);
	ctx.fillText(opts.cols.fc, colsX[3]!, tallyTop);
	ctx.fillText(opts.cols.ap, colsX[4]!, tallyTop);

	ctx.font = `20px ${FONT}`;
	result.tallies.forEach((row, i) => {
		const y = tallyTop + 36 + i * 36;
		ctx.fillStyle = i % 2 === 0 ? "#1a1d23" : "#14161a";
		ctx.fillRect(PAD, y - 24, W - PAD * 2, 34);
		ctx.fillStyle = "#ffffff";
		ctx.fillText(row.rank, colsX[0]!, y);
		(["played", "clear", "fc", "ap"] as const).forEach((k, idx) => {
			ctx.fillStyle = "#e2e8f0";
			ctx.fillText(`${row.a[k]} : ${row.b[k]}`, colsX[idx + 1]!, y);
		});
	});

	ctx.fillStyle = "#e2e8f0";
	ctx.font = `bold 20px ${FONT}`;
	ctx.fillText(opts.summary, PAD, h2hTop, W - PAD * 2);

	topRows.forEach((h, i) => {
		const y = h2hTop + 42 + i * rowH;
		ctx.fillStyle = i % 2 === 0 ? "#1a1d23" : "#14161a";
		ctx.fillRect(PAD, y - 24, W - PAD * 2, 34);
		ctx.fillStyle = "#ffffff";
		ctx.font = `19px ${FONT}`;
		ctx.textAlign = "left";
		ctx.fillText(
			`${nameOf(h.id)} (${h.rank} ${h.constant.toFixed(1)})`,
			PAD + 14,
			y,
			580,
		);
		ctx.textAlign = "right";
		ctx.fillStyle = h.diff > 0 ? "#4fc3f7" : "#cbd5e1";
		ctx.fillText(`${h.a.acc.toFixed(2)}%`, W - PAD - 280, y);
		ctx.fillStyle = h.diff < 0 ? "#4fc3f7" : "#cbd5e1";
		ctx.fillText(`${h.b.acc.toFixed(2)}%`, W - PAD - 140, y);
		ctx.fillStyle = "#9aa4b2";
		ctx.fillText(
			h.diff
				? `${h.diff > 0 ? "A +" : "B +"}${Math.abs(h.diff).toFixed(2)}`
				: "=",
			W - PAD - 14,
			y,
		);
	});

	ctx.textAlign = "left";
	ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
	ctx.font = `18px ${FONT}`;
	ctx.fillText(opts.mark, PAD, H - 22);

	return new Promise((resolve, reject) => {
		try {
			canvas.toBlob(resolve, "image/png");
		} catch (err) {
			reject(err);
		}
	});
}

function OnlyChartsDetails({
	name,
	list,
	nameOf,
}: {
	name: string;
	list: readonly CompareRecord[];
	nameOf: (id: string) => string;
}) {
	const { m } = useI18n();
	const t = m.compare;
	const [shown, setShown] = useState(STEP);
	if (!list.length) return null;
	return (
		<details className="cmp-only-details">
			<summary>{fill(t.onlyList, { name, n: list.length })}</summary>
			<div className="data-scroll">
				<table className="data-table">
					<thead>
						<tr>
							<th scope="col">{t.song}</th>
							<th scope="col">{t.level}</th>
							<th scope="col" className="num">
								{t.constant}
							</th>
							<th scope="col" className="num">
								{t.acc}
							</th>
							<th scope="col" className="num">
								{t.rks}
							</th>
						</tr>
					</thead>
					<tbody>
						{list.slice(0, shown).map((r) => (
							<tr key={`${r[0]}:${r[1]}`}>
								<th scope="row" className="data-song">
									<Link href={`${songPath(r[0])}?lv=${r[1]}`} prefetch={false}>
										{nameOf(r[0])}
									</Link>
								</th>
								<td>
									<span className={`chart-level chart-level-${r[1]}`}>
										{r[1]}
									</span>
								</td>
								<td className="num">{r[5].toFixed(1)}</td>
								<td className="num">{r[2].toFixed(2)}%</td>
								<td className="num">{r[6].toFixed(2)}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			{list.length > shown ? (
				<button
					type="button"
					className="btn btn-ghost data-more"
					onClick={() => setShown((n) => n + STEP)}
				>
					{fill(t.more, { n: Math.min(STEP, list.length - shown) })}
				</button>
			) : null}
		</details>
	);
}

function PastForm({
	days,
	selected,
}: {
	days: { day: string; label: string }[];
	selected: string;
}) {
	const { m, locale } = useI18n();
	const t = m.compare;
	const ids = useId();
	return (
		<form
			className="cmp-past"
			method="get"
			action={localePath("/compare", locale)}
		>
			<input type="hidden" name="a" value="me" />
			<div className="field field-col">
				<label className="field-label" htmlFor={`${ids}-day`}>
					{t.pastLabel}
				</label>
				<div className="cmp-row">
					<select
						id={`${ids}-day`}
						className="input"
						name="b"
						defaultValue={
							days.some((d) => `me@${d.day}` === selected)
								? selected
								: `me@${days[0]?.day ?? ""}`
						}
					>
						{days.map((d) => (
							<option key={d.day} value={`me@${d.day}`}>
								{d.label}
							</option>
						))}
					</select>
					<button type="submit" className="btn btn-ghost">
						{t.pastSubmit}
					</button>
				</div>
				<p className="field-hint">{t.pastHint}</p>
			</div>
		</form>
	);
}

export function CompareForm({
	a,
	b,
	signedIn,
	errors,
	days,
}: {
	a: string;
	b: string;
	signedIn: boolean;
	errors: string[];
	days: { day: string; label: string }[];
}) {
	const { m, locale } = useI18n();
	const t = m.compare;
	const ids = useId();
	const [va, setA] = useState(a);
	const [vb, setB] = useState(b);
	return (
		<>
			<form
				className="cmp-form"
				method="get"
				action={localePath("/compare", locale)}
			>
				{(
					[
						["a", t.a, va, setA],
						["b", t.b, vb, setB],
					] as const
				).map(([name, label, value, set]) => (
					<div key={name} className="field field-col">
						<label className="field-label" htmlFor={`${ids}-${name}`}>
							{label}
						</label>
						<div className="cmp-row">
							<input
								id={`${ids}-${name}`}
								className="input"
								name={name}
								value={value}
								placeholder={t.placeholder}
								autoComplete="off"
								spellCheck={false}
								onChange={(e) => set(e.target.value)}
							/>
							{signedIn ? (
								<button
									type="button"
									className="btn btn-ghost"
									onClick={() => set("me")}
								>
									{t.useMine}
								</button>
							) : null}
						</div>
					</div>
				))}
				<button type="submit" className="btn btn-primary cmp-submit">
					{t.submit}
				</button>
				<p className="field-hint cmp-hint">{t.hint}</p>
				{errors.length ? (
					<div className="callout cmp-errors" role="alert">
						{errors.map((e) => (
							<p key={e}>{e}</p>
						))}
					</div>
				) : null}
			</form>
			{signedIn && days.length ? (
				<PastForm days={days} selected={b.toLowerCase()} />
			) : null}
		</>
	);
}

export type ComparePlayer = Pick<CompareSide, "name" | "rks" | "challenge">;

function Player({ side, label }: { side: ComparePlayer; label: string }) {
	const { m } = useI18n();
	const t = m.compare;
	const tier = challengeTier(side.challenge);
	return (
		<div className="cmp-player">
			<p className="cmp-who">{label}</p>
			<p className="cmp-name">{side.name}</p>
			<p className="cmp-stats">
				<span>
					<span className="meta-label">{t.rks} </span>
					<span className="meta-value">{side.rks?.toFixed(4) ?? "—"}</span>
				</span>
				{tier > 0 ? (
					<span>
						<span className="meta-label">{t.challenge} </span>
						<span className="meta-value cmp-clg" data-tier={tier}>
							<span className="cmp-clg-dot" aria-hidden="true" />
							{t.challengeColors[tier]} {side.challenge % 100}
						</span>
					</span>
				) : null}
			</p>
		</div>
	);
}

export function CompareView({
	a,
	b,
	result,
	songs,
	canDare = false,
}: {
	a: ComparePlayer;
	b: ComparePlayer;
	result: CompareResult;
	songs: Record<string, string>;
	canDare?: boolean;
}) {
	const { m } = useI18n();
	const t = m.compare;
	const d = m.dare;
	const ids = useId();
	const [filter, setFilter] = useState<Filter>("all");
	const [levelFilter, setLevelFilter] = useState<LevelFilter>("ALL");
	const [sortKind, setSortKind] = useState<SortKind>("gap");
	const [shown, setShown] = useState(STEP);
	const [dareBusy, setDareBusy] = useState<string | null>(null);
	const [dareNote, setDareNote] = useState<{
		key: string;
		text: string;
	} | null>(null);
	const [picture, setPicture] = useState<"idle" | "busy" | "failed">("idle");

	const rows = useMemo(() => {
		const filtered = result.both.filter((h) => {
			if (filter === "a" && !(h.diff > 0)) return false;
			if (filter === "b" && !(h.diff < 0)) return false;
			if (levelFilter !== "ALL" && h.rank !== levelFilter) return false;
			return true;
		});
		if (sortKind === "gap") return filtered;
		return [...filtered].sort((x, y) => {
			if (sortKind === "closest") {
				return (
					Math.abs(x.diff) - Math.abs(y.diff) ||
					y.constant - x.constant ||
					(x.id < y.id ? -1 : 1)
				);
			}
			return (
				y.constant - x.constant ||
				Math.abs(y.diff) - Math.abs(x.diff) ||
				(x.id < y.id ? -1 : 1)
			);
		});
	}, [result.both, filter, levelFilter, sortKind]);
	const nameOf = (id: string) => songs[id] ?? id.replace(/\.0$/, "");
	const delta = a.rks != null && b.rks != null ? a.rks - b.rks : null;

	async function dare(id: string, rank: string) {
		const key = `${id}:${rank}`;
		setDareBusy(key);
		setDareNote(null);
		try {
			const res = await fetch("/api/dare", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ id, rank }),
			});
			if (!res.ok) throw new Error(String(res.status));
			const { path } = (await res.json()) as { path: string };
			await navigator.clipboard.writeText(
				new URL(path, window.location.origin).href,
			);
			setDareNote({ key, text: fill(d.copied, { days: DARE_DAYS }) });
		} catch {
			setDareNote({ key, text: d.failed });
		} finally {
			setDareBusy(null);
		}
	}

	async function downloadPicture() {
		setPicture("busy");
		try {
			const summary = [
				fill(t.h2hSummary, {
					n: result.both.length,
					a: a.name,
					b: b.name,
					wa: result.wins.a,
					wb: result.wins.b,
				}),
				result.wins.ties ? fill(t.ties, { n: result.wins.ties }) : "",
			]
				.filter(Boolean)
				.join(" ");
			const blob = await drawComparePicture({
				a,
				b,
				result,
				nameOf,
				title: t.title,
				summary,
				mark: fill(m.tiers.mark, { host: new URL(SITE_ORIGIN).host }),
				cols: {
					level: t.level,
					played: t.played,
					clear: t.clear,
					fc: t.fc,
					ap: t.ap,
				},
			});
			if (!blob) {
				setPicture("failed");
				return;
			}
			saveBlob(blob, "compare.png");
			setPicture("idle");
		} catch {
			setPicture("failed");
		}
	}

	return (
		<>
			<div className="cmp-players">
				<Player side={a} label={t.a} />
				<p className="cmp-vs" aria-hidden="true">
					{delta != null
						? `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${Math.abs(delta).toFixed(4)}`
						: "vs"}
				</p>
				<Player side={b} label={t.b} />
			</div>
			<div className="cmp-actions">
				<button
					type="button"
					className="btn btn-ghost btn-sm"
					disabled={picture === "busy"}
					onClick={() => void downloadPicture()}
				>
					<DownloadSimple size={16} weight="bold" aria-hidden />
					{picture === "busy" ? t.imageBusy : t.image}
				</button>
				{picture === "failed" ? (
					<span className="field-hint" role="status">
						{t.imageFailed}
					</span>
				) : null}
			</div>

			<section className="song-section" aria-labelledby={`${ids}-lv`}>
				<h2 id={`${ids}-lv`}>{t.levelsTitle}</h2>
				<div className="data-scroll">
					<table className="data-table cmp-tally">
						<thead>
							<tr>
								<th scope="col">{t.level}</th>
								{(["played", "clear", "fc", "ap"] as const).map((k) => (
									<th key={k} scope="col" className="num">
										{t[k]}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{result.tallies.map((row) => (
								<tr key={row.rank}>
									<th scope="row">
										<span className={`chart-level chart-level-${row.rank}`}>
											{row.rank}
										</span>
									</th>
									{(["played", "clear", "fc", "ap"] as const).map((k) => {
										const x = row.a[k];
										const y = row.b[k];
										return (
											<td key={k} className="num">
												<span data-lead={x > y || undefined}>{x}</span>
												<span className="muted"> : </span>
												<span data-lead={y > x || undefined}>{y}</span>
											</td>
										);
									})}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</section>

			<section className="song-section" aria-labelledby={`${ids}-h2h`}>
				<h2 id={`${ids}-h2h`}>{t.h2hTitle}</h2>
				<p>
					{fill(t.h2hSummary, {
						n: result.both.length,
						a: a.name,
						b: b.name,
						wa: result.wins.a,
						wb: result.wins.b,
					})}{" "}
					{result.wins.ties ? fill(t.ties, { n: result.wins.ties }) : null}
				</p>
				{result.onlyA || result.onlyB ? (
					<div className="cmp-only-wrap">
						<OnlyChartsDetails
							name={a.name}
							list={result.onlyAList}
							nameOf={nameOf}
						/>
						<OnlyChartsDetails
							name={b.name}
							list={result.onlyBList}
							nameOf={nameOf}
						/>
					</div>
				) : null}
				<div className="cmp-controls">
					<SegRadio
						legend={t.filter}
						value={filter}
						options={(["all", "a", "b"] as const).map((value) => ({
							value,
							label: fill(t.filters[value], {
								name: value === "a" ? a.name : b.name,
							}),
						}))}
						onChange={(next) => {
							setFilter(next);
							setShown(STEP);
						}}
					/>
					<SegRadio
						legend={t.levelFilter}
						value={levelFilter}
						options={LEVEL_FILTERS.map((value) => ({
							value,
							label: value === "ALL" ? t.levelAll : value,
						}))}
						onChange={(next) => {
							setLevelFilter(next);
							setShown(STEP);
						}}
					/>
					<SegRadio
						legend={t.sortLabel}
						value={sortKind}
						options={SORT_KINDS.map((value) => ({
							value,
							label: t.sorts[value],
						}))}
						onChange={(next) => {
							setSortKind(next);
							setShown(STEP);
						}}
					/>
				</div>
				{rows.length ? (
					<div className="data-scroll cmp-h2h">
						<table className="data-table">
							<thead>
								<tr>
									<th scope="col">{t.song}</th>
									<th scope="col">{t.level}</th>
									<th scope="col" className="num">
										{t.constant}
									</th>
									<th scope="col" className="num">
										{a.name}
									</th>
									<th scope="col" className="num">
										{b.name}
									</th>
									<th scope="col" className="num">
										{t.gap}
									</th>
									{canDare ? <th scope="col">{d.col}</th> : null}
								</tr>
							</thead>
							<tbody>
								{rows.slice(0, shown).map((h) => {
									const rowKey = `${h.id}:${h.rank}`;
									return (
										<tr key={rowKey}>
											<th scope="row" className="data-song">
												<Link
													href={`${songPath(h.id)}?lv=${h.rank}`}
													prefetch={false}
												>
													{nameOf(h.id)}
												</Link>
											</th>
											<td>
												<span className={`chart-level chart-level-${h.rank}`}>
													{h.rank}
												</span>
											</td>
											<td className="num">{h.constant.toFixed(1)}</td>
											<td className="num" data-lead={h.diff > 0 || undefined}>
												{h.a.acc.toFixed(2)}%
											</td>
											<td className="num" data-lead={h.diff < 0 || undefined}>
												{h.b.acc.toFixed(2)}%
											</td>
											<td className="num">
												{h.diff
													? `${h.diff > 0 ? "A +" : "B +"}${Math.abs(h.diff).toFixed(2)}`
													: "="}
											</td>
											{canDare ? (
												<td>
													<button
														type="button"
														className="btn btn-ghost btn-sm"
														disabled={dareBusy === rowKey}
														onClick={() => void dare(h.id, h.rank)}
													>
														{d.col}
													</button>
													{dareNote?.key === rowKey ? (
														<span
															className="field-hint cmp-dare-note"
															role="status"
														>
															{" "}
															{dareNote.text}
														</span>
													) : null}
												</td>
											) : null}
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
				) : (
					<p className="callout">{t.none}</p>
				)}
				{rows.length > shown ? (
					<button
						type="button"
						className="btn btn-ghost data-more"
						onClick={() => setShown((n) => n + STEP)}
					>
						{fill(t.more, { n: Math.min(STEP, rows.length - shown) })}
					</button>
				) : null}
			</section>

			<section className="song-section" aria-labelledby={`${ids}-best`}>
				<h2 id={`${ids}-best`}>{t.bestTitle}</h2>
				<div className="cmp-best">
					{(
						[
							[a, result.best.a],
							[b, result.best.b],
						] as const
					).map(([side, list]) => (
						<div key={side === a ? "a" : "b"}>
							<h3>{side.name}</h3>
							<ol>
								{list.map((r) => (
									<li key={`${r[0]}:${r[1]}`}>
										<Link
											className="cmp-best-song"
											href={`${songPath(r[0])}?lv=${r[1]}`}
											prefetch={false}
										>
											{nameOf(r[0])}
										</Link>
										<span className={`chart-level chart-level-${r[1]}`}>
											{r[1]}
										</span>
										<span className="cmp-best-acc">{r[2].toFixed(2)}%</span>
										<span className="cmp-best-rks">{r[6].toFixed(2)}</span>
									</li>
								))}
							</ol>
						</div>
					))}
				</div>
			</section>
		</>
	);
}
