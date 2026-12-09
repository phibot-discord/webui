import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeFilesStatic } from "@/lib/static-routes";
import {
	buildFilesMetadata,
	renderFilesPage,
} from "@/server/files-page-render";

export const dynamic = "force-static";
export const revalidate = 604800;

export function generateStaticParams() {
	return [{ slug: [] }];
}

export async function generateMetadata({
	params,
}: {
	params: Promise<{ slug?: string[] }>;
}): Promise<Metadata> {
	const decoded = decodeFilesStatic((await params).slug);
	return buildFilesMetadata(decoded ?? {});
}

export default async function FilesStaticPage({
	params,
}: {
	params: Promise<{ slug?: string[] }>;
}) {
	const decoded = decodeFilesStatic((await params).slug);
	if (!decoded) notFound();
	return renderFilesPage(decoded, { dynamic: false });
}
