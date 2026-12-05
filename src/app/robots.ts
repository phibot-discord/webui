import type { MetadataRoute } from "next";
import { LOCALES } from "@/i18n/config";
import { localePath } from "@/lib/locale-path";
import { SITE_ORIGIN } from "@/lib/site";

const PRIVATE_PATHS = [
	"/me",
	"/account",
	"/profile",
	"/progress",
	"/simulate",
	"/targets",
	"/trend",
	"/login",
];

const INTERNAL_PATHS = [
	"/home",
	"/files-static",
	"/guess-daily",
	"/songs-live",
	"/tiers-level",
	"/versions-public",
];

export default function robots(): MetadataRoute.Robots {
	const localized = [...PRIVATE_PATHS, ...INTERNAL_PATHS].flatMap((path) =>
		LOCALES.map((locale) => localePath(path, locale)),
	);
	return {
		rules: {
			userAgent: "*",
			allow: ["/", "/api/og/", "/api/assets"],
			disallow: ["/api/", "/render/", ...localized],
		},
		sitemap: `${SITE_ORIGIN}/sitemap.xml`,
	};
}
