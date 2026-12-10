import { bareId } from "@/lib/chart-catalog";
import type {
	FirstPlaySource,
	PlayEntry,
} from "@/lib/chart-player/firstplay/types";
import { v1Body } from "@/lib/parse";
import { cfFetch } from "./cf-fetch";
import { logger } from "./logger";
import { jsonLoader } from "./manifest";
import { r2Config } from "./r2-base";

export const FIRSTPLAY_INDEX_KEY = "firstplay/index.json";

type ModRef = FirstPlaySource["mods"][number];
type IndexPlay = { play: PlayEntry; mods: ModRef[] };
type Rec = Record<string, unknown>;

const EMPTY: IndexPlay[] = [];
const PLAY_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MOD_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const MOD_FILE = /^firstplay\/mods\/[A-Za-z0-9][A-Za-z0-9._-]*\.json$/;
const VERSION = /^[0-9a-f]{6,40}$/;
const LEVEL = /^[A-Za-z][A-Za-z0-9_]*$/;
const LEAD_MAX = 60;
const OVERRIDE_TTL_MS = 10_000;
const OVERRIDE_TIMEOUT_MS = 3000;

function rec(v: unknown): Rec | undefined {
	return v && typeof v === "object" && !Array.isArray(v)
		? (v as Rec)
		: undefined;
}

function names(v: unknown, re: RegExp): string[] | undefined {
	if (!Array.isArray(v) || !v.length) return undefined;
	return v.every((s) => typeof s === "string" && re.test(s))
		? (v as string[])
		: undefined;
}

function modsOf(v: unknown): Map<string, ModRef> {
	const out = new Map<string, ModRef>();
	for (const [name, raw] of Object.entries(rec(v) ?? {})) {
		const r = rec(raw);
		const file = r?.file;
		const version = r?.v;
		if (!MOD_NAME.test(name)) continue;
		if (typeof file !== "string" || !MOD_FILE.test(file)) continue;
		if (typeof version !== "string" || !VERSION.test(version)) continue;
		out.set(name, { name, file, v: version });
	}
	return out;
}

function optionsOf(v: unknown): PlayEntry["options"] | undefined {
	const r = rec(v);
	if (!r) return undefined;
	const lead = r.lead;
	const out = {
		...(r.backdrop === "black" ? { backdrop: "black" as const } : {}),
		...(typeof lead === "number" &&
		Number.isFinite(lead) &&
		lead >= 0 &&
		lead <= LEAD_MAX
			? { lead }
			: {}),
	};
	return Object.keys(out).length ? out : undefined;
}

export function parseFirstPlayIndex(raw: unknown): IndexPlay[] | undefined {
	const body = v1Body(raw);
	if (!body || !Array.isArray(body.plays)) return undefined;
	const mods = modsOf(body.mods);
	const seen = new Set<string>();
	const out: IndexPlay[] = [];
	for (const item of body.plays) {
		const r = rec(item);
		const id = r?.id;
		const song = r?.song;
		if (!r || typeof id !== "string" || !PLAY_ID.test(id) || seen.has(id)) {
			continue;
		}
		if (typeof song !== "string" || !song.trim()) continue;
		const levels = names(r.levels, LEVEL);
		const wanted = names(r.mods, MOD_NAME);
		if (!levels || !wanted) continue;
		const refs = wanted.flatMap((name) => {
			const ref = mods.get(name);
			return ref ? [ref] : [];
		});
		if (refs.length !== wanted.length) continue;
		const options = optionsOf(r.options);
		seen.add(id);
		out.push({
			play: {
				id,
				song,
				levels: [...levels],
				mods: [...wanted],
				...(options ? { options } : {}),
			},
			mods: refs,
		});
	}
	return out;
}

function baseOf(raw: string | undefined): string {
	const t = raw?.trim() ?? "";
	if (!/^https?:\/\/[^/]/i.test(t)) return "";
	return t.endsWith("/") ? t : `${t}/`;
}

export function firstPlayBase(
	env: Record<string, string | undefined> = process.env,
): string {
	return baseOf(env.FIRSTPLAY_BASE) || baseOf(r2Config().publicBase);
}

const fromR2 = jsonLoader(FIRSTPLAY_INDEX_KEY, parseFirstPlayIndex, EMPTY);

let fromBase:
	| { base: string; until: number; job: Promise<IndexPlay[]> }
	| undefined;

async function readBase(base: string): Promise<IndexPlay[]> {
	const res = await cfFetch(`${base}${FIRSTPLAY_INDEX_KEY}`, {
		timeoutMs: OVERRIDE_TIMEOUT_MS,
	});
	if (!res.ok) {
		await res.body?.cancel().catch(() => undefined);
		return EMPTY;
	}
	return parseFirstPlayIndex(await res.json()) ?? EMPTY;
}

function loadFromBase(base: string): Promise<IndexPlay[]> {
	if (!fromBase || fromBase.base !== base || Date.now() >= fromBase.until) {
		fromBase = {
			base,
			until: Date.now() + OVERRIDE_TTL_MS,
			job: readBase(base).catch((err: unknown) => {
				logger.warn(
					`${FIRSTPLAY_INDEX_KEY} skipped: ${err instanceof Error ? err.message : err}`,
				);
				return EMPTY;
			}),
		};
	}
	return fromBase.job;
}

export function loadFirstPlayIndex(): Promise<IndexPlay[]> {
	const override = baseOf(process.env.FIRSTPLAY_BASE);
	return override ? loadFromBase(override) : fromR2.load();
}

export async function songFirstPlays(
	songId: string,
): Promise<FirstPlaySource[]> {
	const base = firstPlayBase();
	if (!base) return [];
	const plays = await loadFirstPlayIndex().catch(() => EMPTY);
	const want = bareId(songId);
	return plays
		.filter((p) => bareId(p.play.song) === want)
		.map((p) => ({ play: p.play, base, mods: p.mods }));
}

export function resetFirstPlayForTest() {
	fromR2.reset();
	fromBase = undefined;
}
