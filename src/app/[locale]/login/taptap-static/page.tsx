import "@/app/styles/bind.css";
import type { Metadata } from "next";
import { TapLoginPanel } from "@/components/TapLoginPanel";
import { localeHref } from "@/i18n/server";
import { pageMetadata } from "@/server/og-meta";

export const dynamic = "error";

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("login", { noindex: true });
}

export default async function TapLoginStaticPage() {
	return (
		<main id="content" className="page page-bind">
			<TapLoginPanel next={await localeHref("/me")} live />
		</main>
	);
}
