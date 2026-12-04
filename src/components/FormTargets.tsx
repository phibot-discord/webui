"use client";

import { useId, useState } from "react";
import Link from "@/components/LocaleLink";
import { PracticePin } from "@/components/PracticePin";
import { useI18n } from "@/i18n/provider";
import type { FormTarget } from "@/lib/form-targets";
import { PRACTICE_MAX, practiceKey } from "@/lib/practice-list";
import { songPath } from "@/lib/song-path";
import { fill, localizeChartTagName } from "@/phi/lib/card-i18n";
import { roundUp } from "@/phi/lib/targets";
import type { SongNames } from "@/server/save-views";

const pct = (n: number) => `${n.toFixed(2)}%`;

export function FormTargets({
	rows,
	songs,
	kept = [],
}: {
	rows: FormTarget[];
	songs: SongNames;
	kept?: readonly string[];
}) {
	const { m, locale } = useI18n();
	const t = m.formTargets;
	const ids = useId();
	const tagLocale = locale;
	const [note, setNote] = useState<"full" | "failed" | null>(null);
	const onList = new Set(kept);
	return (
		<section
			className="song-section tg-suggest"
			id="below-form"
			aria-labelledby={`${ids}-h`}
		>
			<h2 id={`${ids}-h`} className="desk-section-title">
				{t.title}
			</h2>
			<p className="field-hint">
				{t.lede}{" "}
				<Link href="/profile" prefetch={false}>
					{t.profileLink}
				</Link>
			</p>
			{rows.length ? (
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
									{t.expected}
								</th>
								<th scope="col" className="num">
									{t.gain}
								</th>
								<th scope="col">{t.weak}</th>
								<th scope="col">{m.practice.list}</th>
							</tr>
						</thead>
						<tbody>
							{rows.map((r) => {
								const song = songs[r.id] ?? r.id.replace(/\.0$/, "");
								const goalAcc = roundUp(Math.min(100, r.expected), 2);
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
										<td className="num">{pct(r.acc)}</td>
										<td className="num">
											<Link
												href={`/score?chart=${encodeURIComponent(`${r.id}:${r.rank}`)}&acc=${goalAcc.toFixed(2)}`}
												prefetch={false}
											>
												{pct(r.expected)}
											</Link>
										</td>
										<td className="num">+{r.gain.toFixed(4)}</td>
										<td>
											{r.weak.length ? (
												r.weak.map((name, idx) => {
													const tid = r.weakIds?.[name];
													const label = localizeChartTagName(name, tagLocale);
													const cmin = Math.max(0, r.c - 0.5).toFixed(1);
													const cmax = (r.c + 0.5).toFixed(1);
													return (
														<span key={name}>
															{idx > 0 ? " · " : null}
															{tid != null ? (
																<Link
																	href={`/charts?tag=${tid}&cmin=${cmin}&cmax=${cmax}&status=notAp`}
																	prefetch={false}
																>
																	{label}
																</Link>
															) : (
																label
															)}
														</span>
													);
												})
											) : (
												<span className="muted">—</span>
											)}
										</td>
										<td>
											<PracticePin
												id={r.id}
												rank={r.rank}
												song={song}
												goal={goalAcc >= 100 ? "ap" : "acc"}
												value={goalAcc >= 100 ? undefined : goalAcc}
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
				<p className="callout">{t.none}</p>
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
