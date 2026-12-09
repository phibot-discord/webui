import type { Metadata } from "next";
import { pageMetadata } from "@/server/og-meta";
import { renderTiersPage } from "@/server/tiers-page-render";

export const dynamic = "force-static";
export const revalidate = 604800;

export function generateStaticParams() {
	return [];
}

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("tiers", { path: "/tiers" });
}

export default async function TiersLevelPage({
	params,
}: {
	params: Promise<{ level: string }>;
}) {
	return renderTiersPage((await params).level);
}
