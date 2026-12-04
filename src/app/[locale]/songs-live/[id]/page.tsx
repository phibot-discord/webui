import type { Metadata } from "next";
import {
	buildSongMetadata,
	renderSongPage,
	type SongSearchParams,
} from "@/server/song-page-render";

export const dynamic = "force-dynamic";

type Params = {
	params: Promise<{ id: string }>;
	searchParams: Promise<SongSearchParams>;
};

export async function generateMetadata({
	params,
	searchParams,
}: Params): Promise<Metadata> {
	return buildSongMetadata((await params).id, await searchParams);
}

export default async function SongLivePage({ params, searchParams }: Params) {
	return renderSongPage((await params).id, {
		dynamic: true,
		search: await searchParams,
	});
}
