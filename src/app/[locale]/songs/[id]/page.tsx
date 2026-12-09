import type { Metadata } from "next";
import { buildSongMetadata, renderSongPage } from "@/server/song-page-render";

export const dynamic = "force-static";
export const revalidate = 604800;

export function generateStaticParams() {
	return [];
}

export async function generateMetadata({
	params,
}: {
	params: Promise<{ id: string }>;
}): Promise<Metadata> {
	return buildSongMetadata((await params).id);
}

export default async function SongPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	return renderSongPage((await params).id, { dynamic: false });
}
