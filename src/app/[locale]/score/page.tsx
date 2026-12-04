import "@/app/styles/score.css";
import type { Metadata } from "next";
import { ScoreControl } from "@/components/ScoreControl";
import { pageMetadata } from "@/server/og-meta";

export const dynamic = "error";

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("score", { path: "/score" });
}

export default function ScorePage() {
	return (
		<main id="content" className="page score-page">
			<ScoreControl />
		</main>
	);
}
