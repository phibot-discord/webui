"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Timer } from "@/components/icons";
import Link from "@/components/LocaleLink";
import { useHydrated } from "@/components/Tool";
import { useHeaderSession } from "@/components/useHeaderSession";
import { useI18n } from "@/i18n/provider";
import {
	dismissReminder,
	type ReminderStage,
	readTunnelEnd,
	reminderDismissed,
	reminderStage,
} from "@/lib/tunnel-reminder";
import { fill } from "@/phi/lib/card-i18n";

const TUNNELS_PATH = /\/account\/tunnels\/?$/;
const OTHER_TOAST = ".recap-prompt";

export function TunnelReminder() {
	const { m, locale } = useI18n();
	const t = m.tunnelReminder;
	const hydrated = useHydrated();
	const { signedIn } = useHeaderSession();
	const pathname = usePathname();
	const [due, setDue] = useState<{ end: number; stage: ReminderStage }>();
	const [blocked, setBlocked] = useState(false);

	useEffect(() => {
		if (!signedIn || TUNNELS_PATH.test(pathname)) {
			setDue(undefined);
			return;
		}
		const end = readTunnelEnd(document.cookie);
		const stage = reminderStage(end, Date.now());
		if (
			end === null ||
			!stage ||
			reminderDismissed(window.localStorage, end, stage)
		) {
			setDue(undefined);
			return;
		}
		setDue({ end, stage });
	}, [pathname, signedIn]);

	useEffect(() => {
		if (!due) return;
		const check = () =>
			setBlocked(Boolean(document.querySelector(OTHER_TOAST)));
		check();
		const timer = window.setInterval(check, 2000);
		return () => window.clearInterval(timer);
	}, [due]);

	if (!hydrated || !due || blocked) return null;
	const when = new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(
		Math.max(1, Math.round((due.end - Date.now()) / 86_400_000)),
		"day",
	);
	const dismiss = () => {
		dismissReminder(window.localStorage, due.end, due.stage);
		setDue(undefined);
	};
	return (
		<aside className="toast-card tunnel-toast" aria-label={t.label}>
			<Timer size={22} weight="bold" aria-hidden />
			<p className="toast-card-text">
				{due.stage === "last" ? t.lastDay : fill(t.soon, { when })}
			</p>
			<div className="toast-card-actions">
				<Link
					className="btn btn-sm toast-card-go"
					href="/account/tunnels"
					prefetch={false}
					onClick={dismiss}
				>
					{t.open}
				</Link>
				<button
					type="button"
					className="btn btn-ghost btn-sm"
					onClick={dismiss}
				>
					{t.later}
				</button>
			</div>
		</aside>
	);
}
