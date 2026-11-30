"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "@/components/LocaleLink";
import { useHydrated } from "@/components/Tool";
import { useHeaderSession } from "@/components/useHeaderSession";
import { useI18n } from "@/i18n/provider";
import {
	cacheableAnswer,
	cachedReady,
	cacheReady,
	dismissSoon,
	evaluateRecap,
	markRecapOpened,
	onRecapPage,
	opensIn,
	postponeReady,
	type RecapAnswer,
	type RecapNotice,
	recapAnswer,
} from "@/lib/recap-note";
import { REVIEW_PATH, REVIEW_YEAR, reviewWindow } from "@/lib/review-window";
import { fill } from "@/phi/lib/card-i18n";

const NO_ANSWER: RecapAnswer = { ready: false, closed: false };

async function askReady(): Promise<RecapAnswer> {
	const day = new Date().toISOString().slice(0, 10);
	const cached = cachedReady(day);
	if (cached !== undefined) return { ready: cached, closed: false };
	try {
		const res = await fetch("/api/recap", { cache: "no-store" });
		if (!res.ok) return NO_ANSWER;
		const answer = recapAnswer(await res.json());
		if (cacheableAnswer(answer)) cacheReady(day, answer.ready);
		return answer;
	} catch {
		return NO_ANSWER;
	}
}

export function RecapPrompt() {
	const { m } = useI18n();
	const t = m.wrapped.prompt;
	const hydrated = useHydrated();
	const { signedIn } = useHeaderSession();
	const pathname = usePathname();
	const here = onRecapPage(pathname);
	const [notice, setNotice] = useState<RecapNotice | null>(null);
	const [ready, setReady] = useState(false);

	useEffect(() => {
		let pending: number | undefined;
		const evaluate = (fromTimer: boolean) => {
			const now = Date.now();
			const phase = reviewWindow(now, { NODE_ENV: process.env.NODE_ENV });
			setNotice(evaluateRecap({ phase, now, pathname, signedIn, fromTimer }));
			const wait = signedIn ? opensIn(phase, now) : null;
			if (wait !== null)
				pending = window.setTimeout(() => evaluate(true), wait);
		};
		evaluate(false);
		return () => window.clearTimeout(pending);
	}, [pathname, signedIn]);

	useEffect(() => {
		if (notice !== "ready") {
			setReady(false);
			return;
		}
		let gone = false;
		void askReady().then((answer) => {
			if (gone) return;
			setReady(answer.ready);
			if (answer.closed) setNotice(null);
		});
		return () => {
			gone = true;
		};
	}, [notice]);

	const shown = notice === "soon" || (notice === "ready" && ready);
	if (!hydrated || !shown || here || !signedIn) return null;
	const soon = notice === "soon";
	const go = () => {
		if (soon) dismissSoon();
		else markRecapOpened();
		setNotice(null);
	};
	const away = () => {
		if (soon) dismissSoon();
		else postponeReady(Date.now());
		setNotice(null);
	};
	return (
		<aside
			className="toast-card recap-prompt"
			aria-label={fill(m.wrapped.page, { year: REVIEW_YEAR })}
		>
			<span className="recap-prompt-cards" aria-hidden="true">
				<i />
				<i />
				<i />
			</span>
			<p className="toast-card-text">
				{fill(soon ? t.soon : t.ready, { year: REVIEW_YEAR })}
			</p>
			<div className="toast-card-actions">
				<Link
					className="btn btn-sm toast-card-go"
					href={REVIEW_PATH}
					prefetch={false}
					onClick={go}
				>
					{soon ? t.countdown : t.open}
				</Link>
				<button type="button" className="btn btn-ghost btn-sm" onClick={away}>
					{soon ? m.notice.dismiss : t.later}
				</button>
			</div>
		</aside>
	);
}
