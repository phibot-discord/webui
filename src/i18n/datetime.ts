import { type Locale, localeTag } from "./config";

export function formatDay(day: string, locale: Locale): string {
	return new Intl.DateTimeFormat(localeTag(locale), {
		dateStyle: "long",
		timeZone: "UTC",
	}).format(new Date(`${day}T00:00:00Z`));
}

export function formatDateTime(iso: string, locale: Locale): string {
	const d = new Date(iso);
	if (!Number.isFinite(d.getTime())) return iso;
	return d.toLocaleString(localeTag(locale), {
		timeZone: "Asia/Shanghai",
		dateStyle: "medium",
		timeStyle: "short",
	});
}
