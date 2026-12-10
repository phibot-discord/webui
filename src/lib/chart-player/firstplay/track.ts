import type {
	ClipData,
	ClipEvent,
	ClipKey,
	CurveData,
	DirectorData,
	PPtr,
} from "./types";

export function num(v: unknown, fallback = 0): number {
	if (typeof v === "number") return Number.isNaN(v) ? fallback : v;
	if (typeof v === "boolean") return v ? 1 : 0;
	if (typeof v === "string") {
		if (v === "Infinity") return Number.POSITIVE_INFINITY;
		if (v === "-Infinity") return Number.NEGATIVE_INFINITY;
		const n = Number(v);
		return v.trim() !== "" && !Number.isNaN(n) ? n : fallback;
	}
	return fallback;
}

const f32 = Math.fround;

export const EASE_CURVE = 15;

function easeTables(): Float32Array[] {
	const tables = Array.from({ length: 15 }, () => new Float32Array(101));
	const lin = tables[0]!;
	for (let j = 0; j <= 100; j++) lin[j] = f32(j / 100);
	for (const k of [1, 4, 7, 10]) {
		const n = Math.floor(k / 3) + 2;
		const ins = tables[k]!;
		const outs = tables[k + 1]!;
		const both = tables[k + 2]!;
		for (let j = 0; j <= 100; j++) {
			const x = f32(j / 100);
			ins[j] = f32(x ** n);
			outs[j] = f32(1 - f32(f32(1 - x) ** n));
		}
		for (let i = 0; i < 50; i++) both[i] = f32(0.5 * ins[2 * i]!);
		for (let i = 50; i < 100; i++) {
			both[i] = f32(f32(0.5 * outs[2 * (i - 50)]!) + 0.5);
		}
		both[100] = 1;
	}
	tables[14]!.fill(1);
	return tables;
}

const EASES = easeTables();

export function getEase(progress: number, type: number): number {
	const table = EASES[type];
	if (!table) return progress;
	const x = f32(progress * 100);
	if (!Number.isFinite(x)) return table[0]!;
	const i = Math.trunc(x);
	if (i >= 100) return table[100]!;
	if (i < 0) return table[0]!;
	const a = table[i]!;
	return a + (x - i) * (table[i + 1]! - a);
}

const WRAP_PINGPONG = 0;
const WRAP_REPEAT = 1;
const THIRD = 1 / 3;
const IN_WEIGHT = 1;
const OUT_WEIGHT = 2;

function bezierX(u: number, a: number, b: number): number {
	const r = 1 - u;
	return 3 * r * r * u * a + 3 * r * u * u * b + u * u * u;
}

function bezierDx(u: number, a: number, b: number): number {
	const r = 1 - u;
	return 3 * r * r * a + 6 * r * u * (b - a) + 3 * u * u * (1 - b);
}

export function solveBezier(s: number, a: number, b: number): number {
	if (s <= 0) return 0;
	if (s >= 1) return 1;
	let lo = 0;
	let hi = 1;
	let u = s;
	for (let k = 0; k < 64; k++) {
		const e = bezierX(u, a, b) - s;
		if (Math.abs(e) < 1e-12) break;
		if (e > 0) hi = u;
		else lo = u;
		const d = bezierDx(u, a, b);
		let next = d > 0 ? u - e / d : Number.NaN;
		if (!(next > lo && next < hi)) next = (lo + hi) / 2;
		u = next;
	}
	return u;
}

function clamp01(v: number): number {
	return Number.isFinite(v) ? Math.min(Math.max(v, 0), 1) : THIRD;
}

function wrap(x: number, t0: number, span: number, mode: number): number {
	if (!(span > 0)) return t0;
	if (mode === WRAP_REPEAT) {
		const m = (x - t0) % span;
		return t0 + (m < 0 ? m + span : m);
	}
	const d = 2 * span;
	let m = (x - t0) % d;
	if (m < 0) m += d;
	return t0 + (m <= span ? m : d - m);
}

export class Curve {
	readonly size: number;
	private readonly t: Float64Array;
	private readonly v: Float64Array;
	private readonly inSlope: Float64Array;
	private readonly outSlope: Float64Array;
	private readonly inWeight: Float64Array;
	private readonly outWeight: Float64Array;
	private readonly mode: Uint8Array;
	private readonly pre: number;
	private readonly post: number;

	constructor(data: CurveData | null | undefined) {
		const keys = Array.isArray(data?.m_Curve) ? data.m_Curve : [];
		const n = keys.length;
		this.size = n;
		this.t = new Float64Array(n);
		this.v = new Float64Array(n);
		this.inSlope = new Float64Array(n);
		this.outSlope = new Float64Array(n);
		this.inWeight = new Float64Array(n);
		this.outWeight = new Float64Array(n);
		this.mode = new Uint8Array(n);
		keys.forEach((k, i) => {
			this.t[i] = num(k.time);
			this.v[i] = num(k.value);
			this.inSlope[i] = num(k.inSlope);
			this.outSlope[i] = num(k.outSlope);
			this.inWeight[i] = clamp01(num(k.inWeight, THIRD));
			this.outWeight[i] = clamp01(num(k.outWeight, THIRD));
			this.mode[i] = num(k.weightedMode) & 3;
		});
		this.pre = num(data?.m_PreInfinity, 2);
		this.post = num(data?.m_PostInfinity, 2);
	}

	static fromKeys(keys: readonly ClipKey[]): Curve {
		return new Curve({
			m_Curve: keys.map((k) => ({
				time: num(k[0]),
				value: num(k[1]),
				inSlope: num(k[2]),
				outSlope: num(k[3]),
			})),
		});
	}

	evaluate(time: number): number {
		const n = this.size;
		if (n === 0) return 0;
		const { t, v } = this;
		if (n === 1) return v[0]!;
		const t0 = t[0]!;
		const tn = t[n - 1]!;
		let x = time;
		if (!(x >= t0)) {
			if (this.pre !== WRAP_PINGPONG && this.pre !== WRAP_REPEAT) return v[0]!;
			if (Number.isNaN(x)) return v[0]!;
			x = wrap(x, t0, tn - t0, this.pre);
		} else if (x > tn) {
			if (this.post !== WRAP_PINGPONG && this.post !== WRAP_REPEAT) {
				return v[n - 1]!;
			}
			x = wrap(x, t0, tn - t0, this.post);
		}
		if (x >= tn) return v[n - 1]!;
		let i = 0;
		let hi = n - 1;
		while (i < hi) {
			const m = (i + hi + 1) >> 1;
			if (t[m]! <= x) i = m;
			else hi = m - 1;
		}
		return this.segment(i, x);
	}

	private segment(i: number, x: number): number {
		const t0 = this.t[i]!;
		const v0 = this.v[i]!;
		const v1 = this.v[i + 1]!;
		const dx = this.t[i + 1]! - t0;
		if (!(dx > 0)) return v1;
		const m0 = this.outSlope[i]!;
		const m1 = this.inSlope[i + 1]!;
		if (!Number.isFinite(m0) || !Number.isFinite(m1)) return v0;
		const u = (x - t0) / dx;
		const a = m0 * dx;
		const b = m1 * dx;
		const weighted =
			(this.mode[i]! & OUT_WEIGHT) !== 0 ||
			(this.mode[i + 1]! & IN_WEIGHT) !== 0;
		if (!weighted) {
			const u2 = u * u;
			const u3 = u2 * u;
			return (
				(2 * u3 - 3 * u2 + 1) * v0 +
				(u3 - 2 * u2 + u) * a +
				(u3 - u2) * b +
				(3 * u2 - 2 * u3) * v1
			);
		}
		const w1 = this.mode[i]! & OUT_WEIGHT ? this.outWeight[i]! : THIRD;
		const w2 = this.mode[i + 1]! & IN_WEIGHT ? this.inWeight[i + 1]! : THIRD;
		const s = solveBezier(u, w1, 1 - w2);
		const r = 1 - s;
		const y1 = v0 + w1 * a;
		const y2 = v1 - w2 * b;
		return (
			r * r * r * v0 + 3 * r * r * s * y1 + 3 * r * s * s * y2 + s * s * s * v1
		);
	}
}

type DirectorRow = {
	time: number;
	separated: boolean;
	value: number;
	endValue: number;
	startValue: number;
	ease: number;
	curve: Curve | null;
};

export class Director {
	private readonly keys: DirectorRow[];

	constructor(data: DirectorData | null | undefined) {
		const raw = Array.isArray(data?.keys) ? data.keys : [];
		this.keys = raw.map((k) => {
			const ease = num(k.easeType);
			return {
				time: num(k.time),
				separated: !!num(k.separated),
				value: num(k.value),
				endValue: num(k.endValue),
				startValue: num(k.startValue),
				ease,
				curve: ease === EASE_CURVE ? new Curve(k.animationCurve) : null,
			};
		});
	}

	get size(): number {
		return this.keys.length;
	}

	get start(): number {
		return this.keys[0]?.time ?? 0;
	}

	get end(): number {
		return this.keys[this.keys.length - 1]?.time ?? 0;
	}

	evaluate(t: number): number {
		const keys = this.keys;
		const first = keys[0];
		if (!first) return 0;
		if (t < first.time) return first.separated ? first.endValue : first.value;
		let ai = 0;
		for (let i = 0; i < keys.length; i++) if (keys[i]!.time <= t) ai = i;
		const a = keys[ai]!;
		const b = keys[ai + 1];
		if (!b) return a.separated ? a.startValue : a.value;
		const p = (t - a.time) / (b.time - a.time);
		const raw = a.curve ? a.curve.evaluate(p) : getEase(p, a.ease);
		const e = Math.min(Math.max(raw, 0), 1);
		const from = a.separated ? a.startValue : a.value;
		const to = b.separated ? b.endValue : b.value;
		return from + e * (to - from);
	}
}

type Track = { path: string; type: string; attribute: string; curve: Curve };

type RefTrack = {
	path: string;
	type: string;
	attribute: string;
	t: Float64Array;
	pids: (string | null)[];
};

function refPid(v: PPtr | undefined): string | null {
	return v && typeof v === "object" && typeof v.$ === "string" ? v.$ : null;
}

export class Clip {
	readonly name: string;
	readonly length: number;
	readonly frameRate: number;
	readonly loop: boolean;
	readonly tracks: Track[];
	readonly refs: RefTrack[];
	readonly events: ClipEvent[];

	constructor(data: ClipData) {
		this.name = String(data.m_Name ?? "");
		this.length = Math.max(0, num(data.length));
		this.frameRate = num(data.frameRate, 60);
		this.loop = !!data.loop;
		this.tracks = (Array.isArray(data.curves) ? data.curves : []).map((c) => ({
			path: String(c.path ?? ""),
			type: String(c.type ?? ""),
			attribute: String(c.attribute ?? ""),
			curve: Curve.fromKeys(Array.isArray(c.keys) ? c.keys : []),
		}));
		this.refs = (Array.isArray(data.pptr) ? data.pptr : []).map((c) => {
			const keys = Array.isArray(c.keys) ? c.keys : [];
			return {
				path: String(c.path ?? ""),
				type: String(c.type ?? ""),
				attribute: String(c.attribute ?? ""),
				t: Float64Array.from(keys.map((k) => num(k[0]))),
				pids: keys.map((k) => refPid(k[1])),
			};
		});
		this.events = (Array.isArray(data.events) ? data.events : [])
			.map((e) => ({ ...e, time: num(e.time) }))
			.sort((a, b) => a.time - b.time);
	}

	time(t: number): number {
		const len = this.length;
		if (!(len > 0)) return 0;
		if (this.loop) {
			const m = t % len;
			return m < 0 ? m + len : m;
		}
		return Math.min(Math.max(t, 0), len);
	}

	track(path: string, attribute: string, type?: string): Curve | null {
		for (const c of this.tracks) {
			if (c.path === path && c.attribute === attribute) {
				if (type === undefined || c.type === type) return c.curve;
			}
		}
		return null;
	}

	value(
		path: string,
		attribute: string,
		t: number,
		fallback = 0,
		type?: string,
	): number {
		const c = this.track(path, attribute, type);
		return c ? c.evaluate(this.time(t)) : fallback;
	}

	sample(t: number, out = new Map<string, number>()): Map<string, number> {
		const ct = this.time(t);
		for (const c of this.tracks) {
			out.set(`${c.path}|${c.attribute}`, c.curve.evaluate(ct));
		}
		return out;
	}

	ref(
		path: string,
		attribute: string,
		t: number,
		type?: string,
	): string | null {
		const ct = this.time(t);
		for (const r of this.refs) {
			if (r.path !== path || r.attribute !== attribute) continue;
			if (type !== undefined && r.type !== type) continue;
			let pick = -1;
			for (let i = 0; i < r.t.length; i++) if (r.t[i]! <= ct) pick = i;
			return r.pids[Math.max(0, pick)] ?? null;
		}
		return null;
	}

	fired(t: number, from = Number.NEGATIVE_INFINITY): ClipEvent[] {
		const ct = this.time(t);
		return this.events.filter((e) => e.time <= ct && e.time > from);
	}
}
