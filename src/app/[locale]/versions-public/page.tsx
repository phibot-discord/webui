import type { Metadata } from "next";
import { pageMetadata } from "@/server/og-meta";
import { renderVersionsPage } from "@/server/versions-page-render";

export const revalidate = 604800;

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("versions", { path: "/versions" });
}

export default function VersionsPublicPage() {
	return renderVersionsPage({ dynamic: false });
}
