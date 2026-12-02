"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { X } from "@/components/icons";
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

export function TunnelReminder() {
	const { m, locale } = useI18n();
	const t = m.tunnelReminder;
	const hydrated = useHydrated();
	const { signedIn } = useHeaderSession();
	const pathname = usePathname();
	const [shown, setShown] = useState<{ end: number; stage: ReminderStage }>();

	useEffect(() => {
		if (!signedIn || TUNNELS_PATH.test(pathname)) {
			setShown(undefined);
			return;
		}
		const end = readTunnelEnd(document.cookie);
		const stage = reminderStage(end, Date.now());
		if (
			end === null ||
			!stage ||
			reminderDismissed(window.localStorage, end, stage)
		) {
			setShown(undefined);
			return;
		}
		setShown({ end, stage });
	}, [pathname, signedIn]);

	if (!hydrated || !shown) return null;
	const when = new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(
		Math.max(1, Math.round((shown.end - Date.now()) / 86_400_000)),
		"day",
	);
	const dismiss = () => {
		dismissReminder(window.localStorage, shown.end, shown.stage);
		setShown(undefined);
	};
	return (
		<aside className="tunnel-reminder" aria-label={t.label}>
			<p>{shown.stage === "last" ? t.lastDay : fill(t.soon, { when })}</p>
			<Link
				className="btn btn-primary btn-sm"
				href="/account/tunnels"
				prefetch={false}
				onClick={dismiss}
			>
				{t.open}
			</Link>
			<button
				type="button"
				className="toast-card-close"
				aria-label={m.notice.close}
				title={m.notice.close}
				onClick={dismiss}
			>
				<X size={18} weight="bold" aria-hidden />
			</button>
		</aside>
	);
}
