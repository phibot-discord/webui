import type { Metadata } from "next";
import { pageMetadata } from "@/server/og-meta";
import { renderTiersPage } from "@/server/tiers-page-render";

export const revalidate = 604800;

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("tiers", { path: "/tiers" });
}

export default function TiersPage() {
	return renderTiersPage();
}
