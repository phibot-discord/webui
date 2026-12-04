"use client";

import { type ReactNode, useState } from "react";
import Link from "@/components/LocaleLink";
import { formatDateTime } from "@/i18n/datetime";
import { useI18n } from "@/i18n/provider";
import { songPath } from "@/lib/song-path";
import { fill } from "@/phi/lib/card-i18n";
import type {
	PlayerProfileView,
	ProfileB30Row,
	ProfileChartRow,
	ProfileHistogram,
	ProfileTagUse,
	TagProfileView,
} from "@/server/profile-view";

type Copy = ReturnType<typeof useI18n>["m"]["profile"];

const pct = (n: number) => `${n.toFixed(2)}%`;

function Level({ rank, c }: { rank: string; c?: number }) {
	return (
		<span className={`chart-level chart-level-${rank}`}>
			{rank}
			{c != null ? <span> {c.toFixed(1)}</span> : null}
		</span>
	);
}

const FAINT = 0.03;

function Rating({ value, net }: { value: number; net: number }) {
	return (
		<span
			className="pp-diff"
			data-sign={Math.abs(net) < FAINT ? "flat" : net > 0 ? "up" : "down"}
		>
			{value.toFixed(2)}
		</span>
	);
}

function BestTable({ rows, t }: { rows: ProfileB30Row[]; t: Copy }) {
	return (
		<div className="data-scroll">
			<table className="data-table pp-best">
				<thead>
					<tr>
						<th scope="col">{t.slot}</th>
						<th scope="col">{t.song}</th>
						<th scope="col">{t.level}</th>
						<th scope="col" className="num">
							{t.score}
						</th>
						<th scope="col" className="num">
							{t.acc}
						</th>
						<th scope="col" className="num">
							{t.rks}
						</th>
						<th scope="col" className="num">
							{t.push}
						</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((r) => (
						<tr key={`${r.slot}:${r.id}:${r.rank}`}>
							<td className="muted">{r.slot}</td>
							<th scope="row" className="data-song">
								<Link href={songPath(r.id)} prefetch={false}>
									{r.song}
								</Link>
							</th>
							<td>
								<Level rank={r.rank} c={r.c} />
							</td>
							<td className="num">
								{r.score.toLocaleString("en")}
								{r.score === 1_000_000 ? (
									<span className="pg-badge" data-status="ap">
										{t.ap}
									</span>
								) : r.fc ? (
									<span className="pg-badge" data-status="fc">
										{t.fc}
									</span>
								) : null}
							</td>
							<td className="num">{r.acc.toFixed(4)}%</td>
							<td className="num">{r.rks.toFixed(4)}</td>
							<td className="num muted">{r.push ?? t.noPush}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

function ChartsTable({
	uses,
	charts,
	t,
	label,
	worstFirst,
	aps,
}: {
	uses: ProfileTagUse[];
	charts: ProfileChartRow[];
	t: Copy;
	label: string;
	worstFirst: boolean;
	aps: boolean;
}) {
	const dir = worstFirst ? 1 : -1;
	const key = (i: number) =>
		aps ? (charts[i]?.c ?? 0) : (charts[i]?.diff ?? 0);
	const rows = [...uses].sort((a, b) => dir * (key(a.chart) - key(b.chart)));
	return (
		<div className="data-scroll">
			<table className="data-table pp-charts">
				<caption className="sr-only">{label}</caption>
				<thead>
					<tr>
						<th scope="col">{t.song}</th>
						<th scope="col">{t.level}</th>
						<th scope="col" className="num">
							{t.acc}
						</th>
						<th scope="col" className="num">
							{t.expected}
						</th>
						<th scope="col" className="num">
							{t.rks}
						</th>
						<th scope="col" className="num">
							{t.curve}
						</th>
						<th scope="col" className="num">
							{t.share}
						</th>
						<th scope="col">{t.third}</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((u) => {
						const c = charts[u.chart];
						if (!c) return null;
						return (
							<tr key={`${c.id}:${c.rank}`}>
								<th scope="row" className="data-song">
									<Link href={songPath(c.id)} prefetch={false}>
										{c.song}
									</Link>
								</th>
								<td>
									<Level rank={c.rank} c={c.c} />
								</td>
								<td className="num">
									{pct(c.acc)}
									{c.weight < 1 ? (
										<span className="muted"> ×{c.weight.toFixed(1)}</span>
									) : null}
								</td>
								<td className="num muted">{aps ? "–" : pct(c.expected)}</td>
								<td className="num">
									{aps ? (
										c.rks.toFixed(2)
									) : (
										<Rating value={c.rks} net={c.diff} />
									)}
								</td>
								<td className="num muted">
									{aps ? "–" : c.curveRks.toFixed(2)}
								</td>
								<td className="num muted">{Math.round(u.share * 100)}%</td>
								<td>
									<span className="pp-group" data-group={c.group}>
										{t.groups[c.group]}
									</span>
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
		</div>
	);
}

function TagDetails({
	summary,
	children,
}: {
	summary: ReactNode;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	return (
		// biome-ignore lint/a11y/useSemanticElements: each row is a <details> placed by the grid, so the list roles are set by hand
		<details
			className="pp-tag"
			role="listitem"
			onToggle={(e) => setOpen(e.currentTarget.open)}
		>
			<summary>{summary}</summary>
			{open ? children : null}
		</details>
	);
}

function B30Histogram({
	histogram,
	best,
	label,
}: {
	histogram: ProfileHistogram;
	best: readonly ProfileB30Row[];
	label: string;
}) {
	const [active, setActive] = useState<number | null>(null);
	if (!histogram.slots.length) return null;
	const W = 560;
	const H = 136;
	const PAD_L = 42;
	const PAD_R = 12;
	const PAD_T = 12;
	const PAD_B = 22;
	const plotW = W - PAD_L - PAD_R;
	const plotH = H - PAD_T - PAD_B;
	const n = histogram.slots.length;
	const step = plotW / n;
	const barW = Math.max(4, step - 3);
	const avgY = PAD_T + plotH * (1 - histogram.averagePosition / 100);
	const picked = active != null ? best[active] : undefined;
	return (
		<div className="pp-hist">
			<svg
				className="pp-hist-svg"
				viewBox={`0 0 ${W} ${H}`}
				role="img"
				aria-label={label}
			>
				{histogram.ticks.map((tick) => {
					const y = PAD_T + plotH * (1 - tick.position / 100);
					return (
						<g key={tick.label}>
							<line
								className="pp-hist-grid"
								x1={PAD_L}
								x2={W - PAD_R}
								y1={y}
								y2={y}
							/>
							<text
								className="pp-hist-tick"
								x={PAD_L - 6}
								y={y + 3}
								textAnchor="end"
							>
								{tick.label}
							</text>
						</g>
					);
				})}
				<line
					className="pp-hist-avg"
					x1={PAD_L}
					x2={W - PAD_R}
					y1={avgY}
					y2={avgY}
				/>
				{histogram.slots.map((slot, i) => {
					const h = Math.max(2, (slot.height / 100) * plotH);
					const x = PAD_L + i * step + (step - barW) / 2;
					const y = PAD_T + plotH - h;
					const row = best[i];
					return (
						<rect
							key={slot.label}
							className={`pp-hist-bar is-${slot.kind}${active === i ? " is-active" : ""}`}
							x={x}
							y={y}
							width={barW}
							height={h}
							rx={2}
							onPointerEnter={() => setActive(i)}
							onPointerLeave={() => setActive(null)}
						>
							<title>
								{`${slot.label}${row ? ` · ${row.song} (${row.rank})` : ""}: ${slot.rks.toFixed(4)}`}
							</title>
						</rect>
					);
				})}
				<text className="pp-hist-axis" x={PAD_L} y={H - 5}>
					{histogram.slots[0]?.label}
				</text>
				<text className="pp-hist-axis" x={W - PAD_R} y={H - 5} textAnchor="end">
					{histogram.slots.at(-1)?.label}
				</text>
			</svg>
			<p className="pp-hist-readout field-hint">
				{picked
					? `${picked.slot} · ${picked.song} (${picked.rank}) · ${picked.rks.toFixed(4)}`
					: "\u00A0"}
			</p>
		</div>
	);
}

function CategoryRadar({
	radar,
	label,
}: {
	radar: TagProfileView["radar"];
	label: string;
}) {
	if (!radar || radar.categories.length < 3) return null;
	return (
		<div className="pp-radar">
			<svg
				className="pp-radar-svg"
				viewBox="-32 -12 284 224"
				role="img"
				aria-label={label}
			>
				{radar.grids.map((pts) => (
					<polygon key={pts} className="pp-radar-grid" points={pts} />
				))}
				{radar.axes.map((ax) => (
					<line
						key={`${ax.x},${ax.y}`}
						className="pp-radar-axis"
						x1={110}
						y1={100}
						x2={ax.x}
						y2={ax.y}
					/>
				))}
				<polygon className="pp-radar-shape" points={radar.points} />
				{radar.categories.map((cat) => (
					<g key={cat.name}>
						<circle
							className="pp-radar-dot"
							cx={cat.pointX}
							cy={cat.pointY}
							r={3.5}
						>
							<title>{`${cat.name}: ${cat.shown}`}</title>
						</circle>
						<text
							className="pp-radar-label"
							x={cat.labelX}
							y={cat.labelY}
							textAnchor={cat.anchor}
						>
							{cat.name}
						</text>
						<text
							className="pp-radar-val"
							x={cat.labelX}
							y={cat.labelY + 12}
							textAnchor={cat.anchor}
						>
							{cat.shown}
						</text>
					</g>
				))}
			</svg>
		</div>
	);
}

function TagList({
	profile,
	t,
	kind,
}: {
	profile: TagProfileView;
	t: Copy;
	kind: "tags" | "categories";
}) {
	const rows =
		kind === "tags"
			? profile.tags
			: profile.categories.filter((c) => c.hasVotes);
	return (
		// biome-ignore lint/a11y/useSemanticElements: each row is a <details> placed by the grid, so the list roles are set by hand
		<div className="pp-tags" role="list">
			<div className="pp-tag-head" aria-hidden="true">
				<span>{kind === "tags" ? t.tag : t.category}</span>
				<span className="num">{t.mean}</span>
				<span className="num">{t.net}</span>
				<span className="num">{t.charts}</span>
				<span className="num">{t.hold}</span>
				{kind === "tags" ? <span>{t.verdict}</span> : null}
			</div>
			{rows.map((row) => {
				const side = "side" in row ? row.side : undefined;
				const few = kind === "tags" && row.charts < profile.minTagCharts;
				const aps = profile.basis === "aps";
				return (
					<TagDetails
						key={row.name}
						summary={
							<>
								<span className="pp-tag-name">{row.name}</span>
								<span className="num">
									{aps ? "–" : <Rating value={row.meanRating} net={row.mean} />}
								</span>
								<span className="num">
									{side && !aps ? (
										<Rating value={row.rating} net={row.diff} />
									) : (
										"–"
									)}
								</span>
								<span className="num">{row.charts}</span>
								<span className="num">
									{side ? `${Math.floor(row.hold * 100)}%` : "–"}
								</span>
								{side ? (
									<span
										className="pp-side"
										data-side={side}
										data-slight={
											side !== "even" && (row.slight || !row.firm)
												? ""
												: undefined
										}
									>
										{side === "even"
											? t.sides.even
											: aps
												? t.aps[side]
												: row.faint
													? t.faint[side]
													: !row.firm
														? t.leaning[side]
														: row.slight
															? t.slight[side]
															: t.sides[side]}
									</span>
								) : null}
							</>
						}
					>
						{few ? (
							<p className="field-hint">
								{fill(t.few, { n: profile.minTagCharts })}
							</p>
						) : null}
						{"id" in row && row.id != null ? (
							<p className="field-hint pp-drill">
								<Link
									href={
										profile.range
											? `/charts?tag=${row.id}&cmin=${profile.range.min.toFixed(1)}&cmax=${profile.range.max.toFixed(1)}&status=notAp`
											: `/charts?tag=${row.id}&status=notAp`
									}
									prefetch={false}
								>
									{t.drillTag}
								</Link>
							</p>
						) : null}
						<ChartsTable
							uses={row.uses}
							charts={profile.charts}
							t={t}
							label={fill(t.chartsFor, { name: row.name })}
							worstFirst={row.diff < 0}
							aps={aps}
						/>
					</TagDetails>
				);
			})}
		</div>
	);
}

function TagSection({ view, t }: { view: PlayerProfileView; t: Copy }) {
	const { locale } = useI18n();
	const p = view.profile;
	return (
		<section className="pp-section" aria-labelledby="pp-tags-h">
			<h3 id="pp-tags-h">{t.tagsTitle}</h3>
			{!p ? (
				<p className="lede">{t.votesMissing}</p>
			) : (
				<>
					{p.range ? (
						<p className="pp-meta">
							{fill(t.meta, {
								min: p.range.min.toFixed(1),
								max: p.range.max.toFixed(1),
								scores: p.recordCount,
								charts: p.chartCount,
								votes: p.totalVotes,
							})}
						</p>
					) : null}
					{p.basis === "aps" ? (
						<p className="pp-note">{t.apsNote}</p>
					) : (
						<p className="pp-baseline">
							{fill(t.baseline, { rks: p.rks.toFixed(2) })}
						</p>
					)}
					{p.basis === "history" && p.asOf ? (
						<p className="pp-note">
							{fill(t.historyNote, {
								date: formatDateTime(p.asOf, locale),
							})}
						</p>
					) : null}
					<p className="field-hint">
						<Link href="/tags#formula">{t.howLink}</Link>
						{p.fetchedAt
							? ` · ${fill(t.source, { date: formatDateTime(p.fetchedAt, locale) })}`
							: null}
					</p>
					{p.insufficient ? (
						<p className="pp-note">
							{fill(t.insufficient, { n: p.chartCount, min: p.minCharts })}
						</p>
					) : null}
					{p.categories.some((c) => c.hasVotes) ? (
						<>
							<h4>{t.categoriesTitle}</h4>
							{!p.insufficient && p.basis !== "aps" ? (
								<CategoryRadar radar={p.radar} label={t.radarLabel} />
							) : null}
							<TagList profile={p} t={t} kind="categories" />
						</>
					) : null}
					{p.tags.length ? (
						<>
							<h4>{t.allTagsTitle}</h4>
							<p className="field-hint">
								{fill(t.allTagsHint, {
									hold: Math.round(p.minHold * 100),
									firm: Math.round(p.firmHold * 100),
									n: p.minTagCharts,
								})}
							</p>
							<p className="field-hint">
								<span className="pp-side" data-side="strong" data-slight="">
									{t.leaning.strong}
								</span>{" "}
								<span className="pp-side" data-side="weak" data-slight="">
									{t.slight.weak}
								</span>{" "}
								{t.slightHint}
							</p>
							<TagList profile={p} t={t} kind="tags" />
						</>
					) : null}
				</>
			)}
		</section>
	);
}

export function PlayerProfile({ view }: { view: PlayerProfileView }) {
	const { m } = useI18n();
	const t = m.profile;
	return (
		<div className="pp">
			<h2 className="desk-section-title">{t.title}</h2>
			<p className="lede">{t.lede}</p>
			<section className="pp-section" aria-labelledby="pp-best-h">
				<h3 id="pp-best-h">{t.bestTitle}</h3>
				{view.best.length ? (
					<BestTable rows={view.best} t={t} />
				) : (
					<p className="lede">{t.empty}</p>
				)}
				{view.extra.length ? (
					<>
						<h4>{t.extraTitle}</h4>
						<BestTable rows={view.extra} t={t} />
					</>
				) : null}
			</section>
			<section className="pp-section" aria-labelledby="pp-analysis-h">
				<h3 id="pp-analysis-h">{t.analysisTitle}</h3>
				<dl className="pp-stats">
					<div>
						<dt>{t.average}</dt>
						<dd>{view.average.toFixed(4)}</dd>
					</div>
					<div>
						<dt>{t.stddev}</dt>
						<dd>± {view.stddev.toFixed(4)}</dd>
					</div>
				</dl>
				<B30Histogram
					histogram={view.histogram}
					best={view.best}
					label={t.histLabel}
				/>
			</section>
			<TagSection view={view} t={t} />
		</div>
	);
}
