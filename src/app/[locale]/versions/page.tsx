import type { Metadata } from "next";
import { pageMetadata } from "@/server/og-meta";
import { renderVersionsPage } from "@/server/versions-page-render";

export const dynamic = "force-dynamic";

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("versions", { path: "/versions" });
}

export default async function VersionsPage({
	searchParams,
}: {
	searchParams: Promise<{ from?: string | string[]; to?: string | string[] }>;
}) {
	const q = await searchParams;
	return renderVersionsPage({ from: q.from, to: q.to, dynamic: true });
}
