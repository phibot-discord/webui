import type { Metadata } from "next";
import { LOCALES, type Locale, localeTag } from "@/i18n/config";
import { privacy, terms } from "@/i18n/legal";
import { catalogs, getMessages } from "@/i18n/server";
import { localeAlternates, localePath } from "@/lib/locale-path";
import { OG_SIZE, type OgPage, ogPageUrl } from "@/lib/og";
import { AUTHOR_URL, SITE_ORIGIN } from "@/lib/site";
import { songPath } from "@/lib/song-path";
import { fill } from "@/phi/lib/card-i18n";
import { loadHiddenSong } from "./c9s6";

export type TitleCardPage = Exclude<OgPage, "home">;

const OG_LOCALES: Record<Locale, string> = {
	en: "en_US",
	zh: "zh_CN",
	ja: "ja_JP",
};

type OgCopy = {
	title?: string;
	description?: string;
	url?: string;
	type?: "website" | "profile";
};

export async function ogMetadata(
	image: { url: string; alt: string },
	copy: OgCopy = {},
): Promise<Pick<Metadata, "openGraph" | "twitter">> {
	const { locale, m } = await getMessages();
	const images = [{ ...image, ...OG_SIZE }];
	const { title, description } = copy;
	const alternateLocale = LOCALES.filter((l) => l !== locale).map(
		(l) => OG_LOCALES[l],
	);
	return {
		openGraph: {
			type: copy.type ?? "website",
			siteName: m.brand,
			locale: OG_LOCALES[locale],
			alternateLocale,
			title,
			description,
			url: copy.url,
			images,
		},
		twitter: { card: "summary_large_image", title, description, images },
	};
}

export async function pageOg(
	id: OgPage,
	copy: OgCopy = {},
): Promise<Pick<Metadata, "openGraph" | "twitter">> {
	const { locale, m } = await getMessages();
	const alt =
		id === "home" || !copy.title
			? m.og.cardAlt
			: fill(m.og.pageAlt, { title: copy.title });
	return ogMetadata({ url: ogPageUrl(id, locale), alt }, copy);
}

export async function pageCopy(
	id: TitleCardPage,
	locale: Locale,
): Promise<{ title: string; lede: string }> {
	const m = catalogs[locale];
	switch (id) {
		case "tos":
			return { title: m.legal.terms, lede: terms[locale].lede };
		case "privacy":
			return { title: m.legal.privacy, lede: privacy[locale].lede };
		case "c9s6": {
			const song = await loadHiddenSong().catch(() => null);
			return { title: song?.name ?? m.c9s6.title, lede: m.c9s6.lede };
		}
		case "cards":
			return { title: m.me.title, lede: m.meta.description };
		case "login":
			return { title: m.tapLogin.title, lede: m.tapLogin.lede };
		default:
			return { title: m[id].title, lede: m[id].lede };
	}
}

function localeAlternatesOf(path: string, locale: Locale) {
	return {
		canonical: localePath(path, locale),
		languages: localeAlternates(path),
	};
}

export type PageMetaOpts = {
	noindex?: boolean;
	path?: string;
	title?: string;
	description?: string;
};

export async function pageMetadata(
	id: TitleCardPage,
	opts: PageMetaOpts = {},
): Promise<Metadata> {
	const { locale } = await getMessages();
	const { title, lede } = await pageCopy(id, locale);
	const copy = {
		title: opts.title ?? title,
		description: opts.description ?? lede,
	};
	const url = opts.path && localePath(opts.path, locale);
	return {
		...copy,
		...(opts.noindex ? { robots: { index: false } } : {}),
		...(opts.path ? { alternates: localeAlternatesOf(opts.path, locale) } : {}),
		...(await pageOg(id, { ...copy, url })),
	};
}

function absUrl(path: string, locale: Locale): string {
	return `${SITE_ORIGIN}${localePath(path, locale)}`;
}

function isoDuration(raw?: string): string | undefined {
	if (!raw) return undefined;
	const parts = raw.trim().split(":").map(Number);
	if (parts.some((n) => !Number.isFinite(n) || n < 0)) return undefined;
	if (parts.length === 2) {
		const [m, s] = parts;
		if (m === undefined || s === undefined) return undefined;
		return `PT${m}M${Math.round(s)}S`;
	}
	if (parts.length === 3) {
		const [h, m, s] = parts;
		if (h === undefined || m === undefined || s === undefined) return undefined;
		return `PT${h}H${m}M${Math.round(s)}S`;
	}
	return undefined;
}

export function breadcrumbItems(
	items: readonly { name: string; path: string }[],
	locale: Locale,
) {
	return {
		"@type": "BreadcrumbList",
		itemListElement: items.map((item, i) => ({
			"@type": "ListItem",
			position: i + 1,
			name: item.name,
			item: absUrl(item.path, locale),
		})),
	};
}

export async function siteJsonLd() {
	const { locale, m } = await getMessages();
	const siteId = `${SITE_ORIGIN}/#website`;
	const home = absUrl("/", locale);
	const author = { "@type": "Person", name: m.credit.name, url: AUTHOR_URL };
	return {
		"@context": "https://schema.org",
		"@graph": [
			{
				"@type": "WebSite",
				"@id": siteId,
				url: home,
				name: m.brand,
				alternateName: m.meta.title,
				description: m.meta.description,
				inLanguage: localeTag(locale),
				isAccessibleForFree: true,
				author,
				potentialAction: {
					"@type": "SearchAction",
					target: {
						"@type": "EntryPoint",
						urlTemplate: `${absUrl("/songs", locale)}?q={search_term_string}`,
					},
					"query-input": "required name=search_term_string",
				},
			},
			{
				"@type": "WebApplication",
				"@id": `${SITE_ORIGIN}/#app`,
				name: m.brand,
				url: home,
				description: m.meta.description,
				applicationCategory: "GameApplication",
				operatingSystem: "Any",
				isAccessibleForFree: true,
				inLanguage: LOCALES.map(localeTag),
				offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
				author,
			},
		],
	};
}

export async function pageJsonLd(
	id: TitleCardPage,
	opts: {
		path: string;
		type?: "WebPage" | "CollectionPage" | "WebApplication";
		title?: string;
		description?: string;
		trail?: readonly { name: string; path: string }[];
	},
) {
	const { locale, m } = await getMessages();
	const copy = await pageCopy(id, locale);
	const name = opts.title ?? copy.title;
	const description = opts.description ?? copy.lede;
	const url = absUrl(opts.path, locale);
	const type = opts.type ?? "WebPage";
	const crumbs = [
		{ name: m.brand, path: "/" },
		...(opts.trail ?? []),
		{ name, path: opts.path },
	];
	const pageNode = {
		"@type": type,
		"@id": `${url}#page`,
		url,
		name,
		description,
		inLanguage: localeTag(locale),
		isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
		...(type === "WebApplication"
			? {
					applicationCategory: "GameApplication",
					operatingSystem: "Any",
					isAccessibleForFree: true,
					offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
				}
			: {}),
	};
	return {
		"@context": "https://schema.org",
		"@graph": [pageNode, breadcrumbItems(crumbs, locale)],
	};
}

export async function songJsonLd(song: {
	id: string;
	title: string;
	composer?: string;
	chapter?: string;
	length?: string;
	aliases?: readonly string[];
	levels: readonly { rank: string; constant: number; label?: string }[];
}) {
	const { locale, m } = await getMessages();
	const path = songPath(song.id);
	const url = absUrl(path, locale);
	const duration = isoDuration(song.length);
	const description = fill(m.songPage.description, {
		title: song.title,
		composer: song.composer || "—",
		levels: song.levels
			.map((l) => `${l.rank} ${l.label ?? l.constant.toFixed(1)}`)
			.join(locale === "en" ? ", " : "、"),
	});
	const recording = {
		"@type": "MusicRecording",
		"@id": `${url}#recording`,
		url,
		name: song.title,
		description,
		inLanguage: localeTag(locale),
		isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
		...(song.composer
			? { byArtist: { "@type": "MusicGroup", name: song.composer } }
			: {}),
		...(song.chapter
			? { inAlbum: { "@type": "MusicAlbum", name: song.chapter } }
			: {}),
		...(duration ? { duration } : {}),
		...(song.aliases?.length
			? { alternateName: song.aliases.slice(0, 12) }
			: {}),
	};
	const crumbs = [
		{ name: m.brand, path: "/" },
		{ name: m.songs.title, path: "/songs" },
		{ name: song.title, path },
	];
	return {
		"@context": "https://schema.org",
		"@graph": [recording, breadcrumbItems(crumbs, locale)],
	};
}

export async function homeMetadata(): Promise<Metadata> {
	const { locale, m } = await getMessages();
	const copy = { title: m.meta.title, description: m.meta.description };
	return {
		title: { absolute: copy.title },
		description: copy.description,
		alternates: localeAlternatesOf("/", locale),
		...(await pageOg("home", { ...copy, url: localePath("/", locale) })),
	};
}
