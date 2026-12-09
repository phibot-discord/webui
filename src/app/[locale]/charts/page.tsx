import "@/app/styles/chart-player.css";
import type { Metadata } from "next";
import { ChartBrowser } from "@/components/ChartBrowser";
import { JsonLd } from "@/components/JsonLd";
import { getMessages } from "@/i18n/server";
import { filterChoices, parseChartQuery } from "@/lib/chart-browse-query";
import { inGameSongs } from "@/lib/chart-catalog";
import { loadTagVotes } from "@/phi/lib/chart-tag-votes";
import { browseView } from "@/server/chart-browse";
import { chartCatalog } from "@/server/charts";
import { pageJsonLd, pageMetadata } from "@/server/og-meta";

export const revalidate = 604800;

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("charts", { path: "/charts" });
}

export default async function ChartsPage() {
	const [{ m, locale }, catalog, votes] = await Promise.all([
		getMessages(),
		chartCatalog(),
		loadTagVotes().catch(() => undefined),
	]);
	const t = m.charts;
	const list = inGameSongs(catalog.list);
	const view = browseView(list, votes, locale);
	const initial = parseChartQuery(
		new URLSearchParams(),
		filterChoices(view, false),
	);
	const structured = await pageJsonLd("charts", {
		path: "/charts",
		type: "CollectionPage",
	});
	return (
		<main id="content" className="page charts-page">
			<JsonLd data={structured} />
			<h1>{t.title}</h1>
			<p className="lede">{t.lede}</p>
			<ChartBrowser view={view} mine={null} initial={initial} />
			<p className="field-hint cb-note">{t.tagsNote}</p>
		</main>
	);
}
