"use client";

import { useHydrated } from "@/components/Tool";
import { localeTag } from "@/i18n/config";
import { formatDateTime } from "@/i18n/datetime";
import { useI18n } from "@/i18n/provider";

export function SyncTime({ iso }: { iso: string }) {
	const { locale, m } = useI18n();
	const client = useHydrated();
	const d = new Date(iso);
	if (!Number.isFinite(d.getTime())) return <>{iso}</>;
	if (!client) {
		return (
			<time dateTime={iso} title="UTC+8">
				{formatDateTime(iso, locale)}
			</time>
		);
	}
	const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	return (
		<time dateTime={iso} title={m.me.timeZone.replaceAll("{zone}", zone)}>
			{d.toLocaleString(localeTag(locale), {
				dateStyle: "medium",
				timeStyle: "short",
			})}
		</time>
	);
}

export function TimedText({ text, iso }: { text: string; iso: string }) {
	const [before = "", after = ""] = text.split("{time}");
	return (
		<>
			{before}
			<SyncTime iso={iso} />
			{after}
		</>
	);
}
