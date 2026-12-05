import { JsonLd } from "@/components/JsonLd";
import Link from "@/components/LocaleLink";
import { TierList } from "@/components/TierList";
import { getMessages } from "@/i18n/server";
import { inGameSongs } from "@/lib/chart-catalog";
import { fill } from "@/phi/lib/card-i18n";
import { publicObjectUrls } from "@/server/asset-links";
import { chartCatalog } from "@/server/charts";
import { pageJsonLd } from "@/server/og-meta";
import { pickLevel, tierItems, tierLevels } from "@/server/tier-list";

export async function renderTiersPage(levelParam?: string) {
	const [{ m }, catalog, links, structured] = await Promise.all([
		getMessages(),
		chartCatalog(),
		publicObjectUrls(),
		pageJsonLd("tiers", { path: "/tiers", type: "WebApplication" }),
	]);
	const t = m.tiers;
	const list = inGameSongs(catalog.list);
	const levels = tierLevels(list);
	const level = pickLevel(levels, levelParam);
	if (level === undefined) {
		return (
			<main id="content" className="page tiers-page">
				<JsonLd data={structured} />
				<h1>{t.title}</h1>
				<p className="lede">{t.lede}</p>
				<p className="callout">{m.charts.none}</p>
			</main>
		);
	}
	const items = tierItems(list, level, links);
	return (
		<main id="content" className="page tiers-page">
			<JsonLd data={structured} />
			<h1>{t.title}</h1>
			<p className="lede">{t.lede}</p>
			<nav className="files-views" aria-label={t.level}>
				<ul>
					{levels.map(({ level: l, count }) => (
						<li key={l}>
							<Link
								href={`/tiers?l=${l}`}
								prefetch={false}
								aria-current={l === level ? "page" : undefined}
							>
								{fill(t.levelOf, { level: l, n: count })}
							</Link>
						</li>
					))}
				</ul>
			</nav>
			<TierList key={level} level={level} items={items} mine={null} />
		</main>
	);
}
