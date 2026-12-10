import { type ModData, pidOf } from "../../data";
import type { ModEnv, NoteInfo } from "../../engine";
import { num } from "../../track";
import type { ModObject } from "../../types";

export { num, pidOf };

export type Color = [number, number, number, number];

export function clamp01(v: number): number {
	return v < 0 ? 0 : Math.min(v, 1);
}

export function field(o: unknown, key: string): unknown {
	return o && typeof o === "object"
		? (o as Record<string, unknown>)[key]
		: undefined;
}

export function color(o: unknown, d: Color): Color {
	return [
		num(field(o, "r"), d[0]),
		num(field(o, "g"), d[1]),
		num(field(o, "b"), d[2]),
		num(field(o, "a"), d[3]),
	];
}

export function vec2(o: unknown, dx = 0, dy = 0): [number, number] {
	return [num(field(o, "x"), dx), num(field(o, "y"), dy)];
}

export function outCubic(p: number): number {
	const q = clamp01(p) - 1;
	return clamp01(q * q * q + 1);
}

export function rand(seed: number, i: number, k: number): number {
	let h = Math.imul(seed | 0, 0x27d4eb2d) ^ Math.imul(i | 0, 0x165667b1);
	h = Math.imul(h ^ Math.imul(k | 0, 0x85ebca77), 0xc2b2ae3d);
	h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
	h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
	h ^= h >>> 15;
	return (h >>> 0) / 4294967296;
}

export function copy(o: unknown): Record<string, unknown> {
	return JSON.parse(JSON.stringify(o ?? {})) as Record<string, unknown>;
}

export function scriptData(
	data: ModData,
	name: string,
): Record<string, unknown> {
	return data.script(name)?.[1].data ?? {};
}

export function refData(
	data: ModData,
	v: unknown,
): Record<string, unknown> | null {
	return data.ref(v)?.data ?? null;
}

export type Clip = {
	pid: string;
	volume: number;
	loop: boolean;
	length: number;
};

export function audioSource(data: ModData, v: unknown): Clip | null {
	const src = data.ref(v);
	if (src?.type !== "AudioSource") return null;
	const pid = pidOf(src.data.m_audioClip);
	if (!pid) return null;
	const clip: ModObject | null = data.obj(pid);
	return {
		pid,
		volume: num(src.data.m_Volume, 1),
		loop: !!num(src.data.Loop, 0),
		length: num(clip?.data.m_Length, 0),
	};
}

export function spritePid(data: ModData, go: string | null): string | null {
	const img = data.component(go, "UnityEngine.UI.Image");
	return img ? pidOf(img[1].data.m_Sprite) : null;
}

type Judged = {
	owner: object | null;
	pending: number[];
	dirty: boolean;
	times: Float64Array | null;
	version: number;
};

const judged = new WeakMap<object, Judged>();

function judgedOf(env: ModEnv): Judged {
	let j = judged.get(env);
	if (!j) {
		j = { owner: null, pending: [], dirty: false, times: null, version: 0 };
		judged.set(env, j);
	}
	return j;
}

export function collect(env: ModEnv, owner: object, note: NoteInfo) {
	const j = judgedOf(env);
	if (j.owner !== owner) {
		j.owner = owner;
		j.pending = [];
	}
	j.pending.push(note.kind === "hold" ? note.end : note.time);
	j.dirty = true;
}

export function judgeTimes(env: ModEnv): Float64Array | null {
	const j = judgedOf(env);
	if (j.dirty) {
		j.times = Float64Array.from(j.pending).sort();
		j.dirty = false;
		j.version++;
	}
	return j.times;
}

export function judgeVersion(env: ModEnv): number {
	judgeTimes(env);
	return judgedOf(env).version;
}

export function scoreAt(env: ModEnv, t: number): number {
	const times = judgeTimes(env);
	if (!times?.length) return 1000000;
	let lo = 0;
	let hi = times.length;
	while (lo < hi) {
		const m = (lo + hi) >> 1;
		if ((times[m] ?? 0) <= t) lo = m + 1;
		else hi = m;
	}
	return (1000000 * lo) / times.length;
}
