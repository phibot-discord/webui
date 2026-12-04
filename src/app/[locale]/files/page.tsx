import type { Metadata } from "next";
import {
	buildFilesMetadata,
	type FilesSearch,
	renderFilesPage,
} from "@/server/files-page-render";

export const dynamic = "force-dynamic";

export async function generateMetadata({
	searchParams,
}: {
	searchParams: Promise<FilesSearch>;
}): Promise<Metadata> {
	return buildFilesMetadata(await searchParams);
}

export default async function FilesPage({
	searchParams,
}: {
	searchParams: Promise<FilesSearch>;
}) {
	return renderFilesPage(await searchParams, { dynamic: true });
}
