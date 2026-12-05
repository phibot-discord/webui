import { packOf } from "@/lib/assets";
import { bareId, isExtraPackLevel, packLevelName } from "@/lib/chart-catalog";
import { getInfo } from "@/phi/lib/get-info";
import { isPhiraLevel, phiraPackFile, phiraPackKey } from "@/phi/lib/phira";
import { publicFiles } from "./assets";
import { cellOf } from "./charts";
import { foolsPack } from "./fools";
import { historyPack } from "./history";
import { type R2Stream, streamR2Object } from "./r2";
import { removedExtraLevels, removedPack } from "./removed";
import { ensureSongInfo } from "./song-info";

export type PhiraErr = {
	error: "bad_level" | "unknown_chart" | "missing";
};

function songOf(id: string) {
	const bare = bareId(id);
	return getInfo.raw(bare) || getInfo.raw(`${bare}.0`);
}

async function stream(
	key: string,
	filename: string,
): Promise<({ filename: string } & R2Stream) | PhiraErr> {
	const got = await streamR2Object(key);
	return got ? { filename, ...got } : { error: "missing" };
}

export type PhiraTarget = { key: string; filename: string };

export async function resolvePhira(
	id: string,
	level: string,
	ver?: string,
): Promise<PhiraTarget | PhiraErr> {
	if (!isPhiraLevel(level) && !isExtraPackLevel(level)) {
		return { error: "bad_level" };
	}
	if (ver) {
		const old = await historyPack(id, level, ver);
		return old
			? { key: old.key, filename: old.filename }
			: { error: "unknown_chart" };
	}
	await ensureSongInfo();
	const gone = await removedPack(id, level);
	if (gone) return { key: gone.key, filename: gone.filename };
	const song = songOf(id);
	if (song && isPhiraLevel(level) && cellOf(song.chart?.[level])) {
		return {
			key: phiraPackKey(song.id, level),
			filename: phiraPackFile(song.id, level),
		};
	}
	const special = isPhiraLevel(level) ? await foolsPack(id, level) : undefined;
	if (special) return { key: special.key, filename: special.filename };
	if (song && isExtraPackLevel(level)) {
		return {
			key: phiraPackKey(song.id, level),
			filename: phiraPackFile(song.id, level),
		};
	}
	return { error: "unknown_chart" };
}

export async function buildPhira(
	id: string,
	level: string,
	ver?: string,
): Promise<({ filename: string } & R2Stream) | PhiraErr> {
	const target = await resolvePhira(id, level, ver);
	if ("error" in target) return target;
	return stream(target.key, target.filename);
}

const extrasOf = new WeakMap<
	readonly { key: string }[],
	Map<string, string[]>
>();

function extraPacks(files: readonly { key: string }[]): Map<string, string[]> {
	let byStem = extrasOf.get(files);
	if (byStem) return byStem;
	byStem = new Map();
	for (const { key } of files) {
		const pack = key.startsWith("phira/") ? packOf(key) : undefined;
		if (!pack || !isExtraPackLevel(pack.folder)) continue;
		byStem.set(pack.stem, [...(byStem.get(pack.stem) ?? []), pack.folder]);
	}
	extrasOf.set(files, byStem);
	return byStem;
}

const keysOf = new WeakMap<object, { key: string }[]>();

async function publicKeys(): Promise<{ key: string }[]> {
	const byKey = await publicFiles();
	let keys = keysOf.get(byKey);
	if (!keys) {
		keys = [...byKey.values()];
		keysOf.set(byKey, keys);
	}
	return keys;
}

export async function phiraExtras(
	id: string,
	list: () => Promise<{ key: string }[]> = publicKeys,
): Promise<string[]> {
	await ensureSongInfo();
	const song = songOf(id);
	const [files, removed] = await Promise.all([
		song ? list().catch(() => []) : [],
		removedExtraLevels(id).catch(() => []),
	]);
	const levels = song ? (extraPacks(files).get(bareId(song.id)) ?? []) : [];
	return [...new Set([...levels, ...removed])].sort((a, b) =>
		(packLevelName(a)?.label ?? a).localeCompare(packLevelName(b)?.label ?? b),
	);
}
