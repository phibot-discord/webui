import "@/app/styles/tags.css";
import "@/app/styles/chart-player.css";
import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { TagGlossary } from "@/components/TagGlossary";
import { EXAMPLE_VOTED, tagExample } from "@/lib/tag-example";
import type { ChartTagTreeNode } from "@/phi/lib/b30-analysis";
import { loadChartTagTree } from "@/phi/lib/chart-tags-api";
import { publicObjectUrls } from "@/server/asset-links";
import { pageJsonLd, pageMetadata } from "@/server/og-meta";
import { type TagClipView, tagClipViews } from "@/server/tag-clips";

export const revalidate = 43200;

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("tags", { path: "/tags" });
}

async function tagTree(): Promise<ChartTagTreeNode[]> {
	try {
		return await loadChartTagTree();
	} catch {
		return [];
	}
}

async function clips(): Promise<Record<string, TagClipView>> {
	try {
		return await tagClipViews(await publicObjectUrls());
	} catch {
		return {};
	}
}

export default async function TagsPage() {
	const [tree, clipViews, structured] = await Promise.all([
		tagTree(),
		clips(),
		pageJsonLd("tags", { path: "/tags", type: "CollectionPage" }),
	]);
	return (
		<main id="content" className="page tags-page">
			<JsonLd data={structured} />
			<TagGlossary
				tree={tree}
				clips={clipViews}
				example={tagExample()}
				voted={EXAMPLE_VOTED}
			/>
		</main>
	);
}
