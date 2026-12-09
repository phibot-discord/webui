import "@/app/styles/songs.css";
import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import {
	SongLookup,
	type SongLookupExample,
	type SongLookupInitial,
	type SongRow,
} from "@/components/SongLookup";
import type { ChartSummary } from "@/lib/chart-catalog";
import { rankSongs } from "@/lib/song-search";
import { ALIAS_MAX_LEN } from "@/server/aliases";
import { songCatalog } from "@/server/charts";
import { pageJsonLd, pageMetadata } from "@/server/og-meta";

export const revalidate = 604800;

const SHOWN = 20;
const EXAMPLES = ["无限光", "ASA", "Ad"];

function allSongs(list: readonly ChartSummary[]): SongRow[] {
	const rows = list.map(({ id, song, composer, charts, gone, special }) => ({
		id,
		song,
		composer,
		charts,
		...(gone ? { gone } : {}),
		...(special ? { special } : {}),
	}));
	const rank = (s: SongRow) => (s.special ? 2 : s.gone ? 1 : 0);
	return rows
		.map((s, i) => ({ s, i }))
		.sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i)
		.map(({ s }) => s);
}

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("songs", { path: "/songs" });
}

export default async function SongsPage() {
	let initial: SongLookupInitial = { q: "", total: 0, hits: [] };
	let all: SongRow[] = [];
	let examples: SongLookupExample[] = EXAMPLES.map((text) => ({
		q: text,
		songs: [],
	}));
	try {
		const { list } = await songCatalog();
		all = allSongs(list);
		examples = EXAMPLES.map((text) => ({
			q: text,
			songs: rankSongs(list, text, { exact: true }).map((hit) => hit.song.song),
		}));
	} catch {
		initial = { q: "", total: 0, hits: [], failed: true };
	}
	const structured = await pageJsonLd("songs", {
		path: "/songs",
		type: "CollectionPage",
	});
	return (
		<main id="content" className="page songs-page">
			<JsonLd data={structured} />
			<SongLookup
				initial={initial}
				examples={examples}
				all={all}
				shown={SHOWN}
				maxLength={ALIAS_MAX_LEN}
			/>
		</main>
	);
}
