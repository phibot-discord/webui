import { isLocale, type Locale } from "@/i18n/config";

const OG_PAGES = [
	"home",
	"songs",
	"score",
	"phira",
	"mp",
	"status",
	"tos",
	"privacy",
	"files",
	"pv",
	"collection",
	"texts",
	"timeline",
	"c9s6",
	"cards",
	"tags",
	"simulate",
	"targets",
	"profile",
	"progress",
	"trend",
	"compare",
	"versions",
	"charts",
	"guess",
	"timing",
	"tiers",
	"manual",
	"account",
	"login",
] as const;
export type OgPage = (typeof OG_PAGES)[number];

export const OG_VERSION = "2";
export const OG_SIZE = { width: 1200, height: 630 } as const;

export const OG_QUERY = {
	lang: (value: string) => isLocale(value),
	v: (value: string) => value === OG_VERSION,
};

export function isOgPage(v: string): v is OgPage {
	return (OG_PAGES as readonly string[]).includes(v);
}

export function ogPageUrl(id: OgPage, locale: Locale): string {
	return `/api/og/${id}?lang=${locale}&v=${OG_VERSION}`;
}

export function ogShareUrl(slug: string, kind: string, locale: Locale): string {
	return `/api/og/share/${encodeURIComponent(slug)}/${encodeURIComponent(kind)}?lang=${locale}&v=${OG_VERSION}`;
}
