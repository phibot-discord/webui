"use client";

import { useId, useState } from "react";
import Link from "@/components/LocaleLink";
import { PracticePin } from "@/components/PracticePin";
import { useI18n } from "@/i18n/provider";
import { PRACTICE_MAX, practiceKey } from "@/lib/practice-list";
import { songPath } from "@/lib/song-path";
import { fill } from "@/phi/lib/card-i18n";
import type { SuggestionsView } from "@/server/save-views";

export function TargetSuggestions({
	view,
	kept = [],
}: {
	view: SuggestionsView;
	kept?: readonly string[];
}) {
	const { m } = useI18n();
	const t = m.suggest;
	const ids = useId();
	const [note, setNote] = useState<"full" | "failed" | null>(null);
	if (!view.rows.length) return null;
	const onList = new Set(kept);
	const nameOf = (id: string) => view.songs[id] ?? id.replace(/\.0$/, "");
	return (
		<section
			className="song-section tg-suggest"
			id="try-next"
			aria-labelledby={`${ids}-h`}
		>
			<h2 id={`${ids}-h`} className="desk-section-title">
				{t.title}
			</h2>
			<p className="field-hint">{t.basis[view.basis]}</p>
			<div className="data-scroll">
				<table className="data-table">
					<thead>
						<tr>
							<th scope="col">{t.song}</th>
							<th scope="col">{t.level}</th>
							<th scope="col" className="num">
								{t.constant}
							</th>
							<th scope="col">{t.like}</th>
							<th scope="col">{m.practice.list}</th>
						</tr>
					</thead>
					<tbody>
						{view.rows.map((r) => {
							const song = nameOf(r.id);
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
									<td>
										{fill(t.likeOf, {
											song: nameOf(r.seed.id),
											level: r.seed.rank,
										})}
									</td>
									<td>
										<PracticePin
											id={r.id}
											rank={r.rank}
											song={song}
											goal="fc"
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
