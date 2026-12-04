"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CaretLeft, CaretRight } from "@/components/icons";
import Link from "@/components/LocaleLink";
import { useI18n } from "@/i18n/provider";
import {
	dayKey,
	FIRST_GUESS_DAY,
	type GuessGame,
	isGuessDay,
	shiftGuessDay,
} from "@/lib/guess";
import { guessDayHref, guessHref } from "@/lib/guess-view";
import { localePath } from "@/lib/locale-path";

export function GuessArchiveNav({
	game,
	day,
	today,
}: {
	game: GuessGame;
	day: string;
	today: string;
}) {
	const { m, locale } = useI18n();
	const t = m.guess;
	const router = useRouter();
	const [maxDay, setMaxDay] = useState(today);

	useEffect(() => {
		const now = dayKey();
		if (now > today) setMaxDay(now);
	}, [today]);

	const prev = shiftGuessDay(day, -1, maxDay);
	const next = shiftGuessDay(day, 1, maxDay);

	return (
		<nav className="guess-archive" aria-label={t.archiveLabel}>
			{prev ? (
				<Link
					className="btn btn-ghost btn-sm"
					href={guessDayHref(game, prev, maxDay)}
					prefetch={false}
					aria-label={t.archivePrev}
					title={prev}
				>
					<CaretLeft size={14} weight="bold" aria-hidden />
					<span>{t.archivePrev}</span>
				</Link>
			) : (
				<button
					type="button"
					className="btn btn-ghost btn-sm"
					disabled
					aria-label={t.archivePrev}
				>
					<CaretLeft size={14} weight="bold" aria-hidden />
					<span>{t.archivePrev}</span>
				</button>
			)}
			<input
				type="date"
				className="input guess-archive-date"
				min={FIRST_GUESS_DAY}
				max={maxDay}
				value={day}
				aria-label={t.archivePick}
				onChange={(e) => {
					const picked = e.target.value;
					if (isGuessDay(picked, maxDay) && picked !== day) {
						router.push(localePath(guessDayHref(game, picked, maxDay), locale));
					}
				}}
			/>
			{next ? (
				<Link
					className="btn btn-ghost btn-sm"
					href={guessDayHref(game, next, maxDay)}
					prefetch={false}
					aria-label={t.archiveNext}
					title={next}
				>
					<span>{t.archiveNext}</span>
					<CaretRight size={14} weight="bold" aria-hidden />
				</Link>
			) : (
				<button
					type="button"
					className="btn btn-ghost btn-sm"
					disabled
					aria-label={t.archiveNext}
				>
					<span>{t.archiveNext}</span>
					<CaretRight size={14} weight="bold" aria-hidden />
				</button>
			)}
			{day !== maxDay ? (
				<Link
					className="btn btn-ghost btn-sm"
					href={guessHref(game, true)}
					prefetch={false}
				>
					{t.archiveToday}
				</Link>
			) : null}
		</nav>
	);
}
