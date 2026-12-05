import "@/app/styles/score.css";
import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { ScoreControl } from "@/components/ScoreControl";
import { pageJsonLd, pageMetadata } from "@/server/og-meta";

export const dynamic = "error";

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("score", { path: "/score" });
}

export default async function ScorePage() {
	const structured = await pageJsonLd("score", {
		path: "/score",
		type: "WebApplication",
	});
	return (
		<main id="content" className="page score-page">
			<JsonLd data={structured} />
			<ScoreControl />
		</main>
	);
}
