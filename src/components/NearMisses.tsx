"use client";

import { useId, useState } from "react";
import Link from "@/components/LocaleLink";
import { PracticePin } from "@/components/PracticePin";
import { useI18n } from "@/i18n/provider";
import { AP_GOODS_MAX } from "@/lib/near-misses";
import { PRACTICE_MAX, practiceKey } from "@/lib/practice-list";
import { songPath } from "@/lib/song-path";
import { fill } from "@/phi/lib/card-i18n";
import type { NearMissesView } from "@/server/save-views";

const pct = (n: number) => `${n.toFixed(2)}%`;
const grouped = (n: number) => n.toLocaleString("en-US");

export function NearMisses({
	view,
	kept = [],
}: {
	view: NearMissesView;
	kept?: readonly string[];
}) {
	const { m } = useI18n();
	const t = m.nearMisses;
	const ids = useId();
	const [note, setNote] = useState<"full" | "failed" | null>(null);
	const onList = new Set(kept);
	const name = (id: string) => view.songs[id] ?? id.replace(/\.0$/, "");
	return (
		<section
			className="song-section nm-section"
			id="near-misses"
			aria-labelledby={`${ids}-h`}
		>
			<h2 id={`${ids}-h`} className="desk-section-title">
				{t.title}
			</h2>
			<p className="field-hint">{t.lede}</p>
			<h3>{t.apTitle}</h3>
			{view.ap.length ? (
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
									{t.score}
								</th>
								<th scope="col" className="num">
									{t.acc}
								</th>
								<th scope="col" className="num">
									{t.goods}
								</th>
								<th scope="col" className="num">
									{t.apGain}
								</th>
								<th scope="col">{m.practice.list}</th>
							</tr>
						</thead>
						<tbody>
							{view.ap.map((r) => {
								const song = name(r.id);
								return (
									<tr key={`${r.id}:${r.rank}`}>
										<th scope="row" className="data-song">
											<Link
												href={`${songPath(r.id)}?lv=${r.rank}`}
												prefetch={false}
											>
												{song}
											</Link>
										</th>
										<td>
											<span className={`chart-level chart-level-${r.rank}`}>
												{r.rank}
											</span>
										</td>
										<td className="num">{r.c.toFixed(1)}</td>
										<td className="num">{grouped(r.score)}</td>
										<td className="num">{pct(r.acc)}</td>
										<td className="num">{r.goods}</td>
										<td className="num">
											{r.gain == null ? "—" : `+${r.gain.toFixed(4)}`}
										</td>
										<td>
											<PracticePin
												id={r.id}
												rank={r.rank}
												song={song}
												goal="ap"
												from={r.acc}
												kept={onList.has(practiceKey(r.id, r.rank))}
												onNote={setNote}
											/>
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			) : (
				<p className="callout">{fill(t.apNone, { n: AP_GOODS_MAX })}</p>
			)}
			<h3>{t.breakTitle}</h3>
			{view.breaks.length ? (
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
									{t.score}
								</th>
								<th scope="col" className="num">
									{t.acc}
								</th>
								<th scope="col" className="num">
									{t.combo}
								</th>
								<th scope="col" className="num">
									{t.goods}
								</th>
								<th scope="col">{m.practice.list}</th>
							</tr>
						</thead>
						<tbody>
							{view.breaks.map((r) => {
								const song = name(r.id);
								return (
									<tr key={`${r.id}:${r.rank}`}>
										<th scope="row" className="data-song">
											<Link
												href={`${songPath(r.id)}?lv=${r.rank}`}
												prefetch={false}
											>
												{song}
											</Link>
										</th>
										<td>
											<span className={`chart-level chart-level-${r.rank}`}>
												{r.rank}
											</span>
										</td>
										<td className="num">{r.c.toFixed(1)}</td>
										<td className="num">{grouped(r.score)}</td>
										<td className="num">{pct(r.acc)}</td>
										<td className="num">
											{r.combo} / {r.notes}
										</td>
										<td className="num">{r.goods}</td>
										<td>
											<PracticePin
												id={r.id}
												rank={r.rank}
												song={song}
												goal="fc"
												from={r.acc}
												kept={onList.has(practiceKey(r.id, r.rank))}
												onNote={setNote}
											/>
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			) : (
				<p className="callout">{t.breakNone}</p>
			)}
			{note ? (
				<p className="callout" role="status">
					{note === "full"
						? fill(m.practice.full, { max: PRACTICE_MAX })
						: m.practice.failed}
				</p>
			) : null}
		</section>
	);
}
