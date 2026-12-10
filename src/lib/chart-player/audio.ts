import { lastAtOrBefore } from "./base";
import { firstAtOrAfter, type Hits } from "./chart";
import type { AudioPlan } from "./firstplay/types";

const LEAD = 0.05;
const LOOKAHEAD = 0.3;
export const HIT_GAIN = 1;
const HIT_MAX = 1.5;
export const MUSIC_GAIN = 0.9;
const SOUND_KINDS = 3;

type Ctx = AudioContext & {
	getOutputTimestamp?: () => { contextTime?: number; performanceTime?: number };
	outputLatency?: number;
};

function noise(seed: number) {
	let s = seed >>> 0;
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		return s / 2147483648 - 1;
	};
}

function synth(
	ctx: BaseAudioContext,
	seconds: number,
	fn: (t: number, rnd: () => number) => number,
): AudioBuffer {
	const rate = ctx.sampleRate;
	const n = Math.ceil(seconds * rate);
	const buf = ctx.createBuffer(1, n, rate);
	const out = buf.getChannelData(0);
	const rnd = noise(n);
	for (let i = 0; i < n; i++) out[i] = fn(i / rate, rnd);
	const tail = Math.min(n, Math.round(rate * 0.004));
	for (let i = 0; i < tail; i++) out[n - 1 - i]! *= i / tail;
	return buf;
}

function bandpass() {
	let x1 = 0;
	let x2 = 0;
	let y1 = 0;
	let y2 = 0;
	return (x: number, fc: number, q: number, rate: number) => {
		const w = (2 * Math.PI * fc) / rate;
		const alpha = Math.sin(w) / (2 * q);
		const a0 = 1 + alpha;
		const y =
			(alpha * x - alpha * x2 + 2 * Math.cos(w) * y1 - (1 - alpha) * y2) / a0;
		x2 = x1;
		x1 = x;
		y2 = y1;
		y1 = y;
		return y;
	};
}

function normalize(buf: AudioBuffer, peak: number): AudioBuffer {
	const d = buf.getChannelData(0);
	let max = 0;
	for (let i = 0; i < d.length; i++) max = Math.max(max, Math.abs(d[i]!));
	if (max > 0) for (let i = 0; i < d.length; i++) d[i]! *= peak / max;
	return buf;
}

export function hitSounds(ctx: BaseAudioContext): AudioBuffer[] {
	const tau = Math.PI * 2;
	const rate = ctx.sampleRate;
	const tap = synth(ctx, 0.09, (t, rnd) => {
		const body =
			Math.sin(tau * 1180 * t) * 0.55 * Math.exp(-t / 0.022) +
			Math.sin(tau * 2650 * t) * 0.25 * Math.exp(-t / 0.012);
		return (body + rnd() * 0.35 * Math.exp(-t / 0.0025)) * 0.9;
	});
	const tick = bandpass();
	const drag = synth(ctx, 0.06, (t, rnd) => {
		const glass =
			Math.sin(tau * 3150 * t) * Math.exp(-t / 0.009) +
			Math.sin(tau * 4920 * t) * 0.55 * Math.exp(-t / 0.005);
		const knock = Math.sin(tau * 1650 * t) * 0.35 * Math.exp(-t / 0.004);
		const click = tick(rnd(), 6000, 1.2, rate) * Math.exp(-t / 0.0012);
		return glass * 0.6 + knock + click * 0.9;
	});
	const snap = bandpass();
	const ring = (t: number, f: number, decay: number) =>
		Math.sin(tau * f * t) * Math.exp(-t / decay);
	const flick = synth(
		ctx,
		0.07,
		(t, rnd) =>
			ring(t, 1400, 0.014) * 0.45 +
			ring(t, 4200, 0.009) * 0.45 +
			ring(t, 6300, 0.005) * 0.25 +
			snap(rnd(), 7000, 1.3, rate) * 0.8 * Math.exp(-t / 0.0012),
	);
	return [normalize(tap, 1), normalize(drag, 0.72), normalize(flick, 0.92)];
}

const CLIP_KNEE = 0.8;
const CLIP_RANGE = 2;

export function limiter(ctx: BaseAudioContext): AudioNode {
	const n = 4096;
	const curve = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		const x = ((i / (n - 1)) * 2 - 1) * CLIP_RANGE;
		const a = Math.abs(x);
		const y =
			a <= CLIP_KNEE
				? a
				: CLIP_KNEE +
					(1 - CLIP_KNEE) * Math.tanh((a - CLIP_KNEE) / (1 - CLIP_KNEE));
		curve[i] = Math.sign(x) * y;
	}
	const shaper = ctx.createWaveShaper();
	shaper.curve = curve;
	shaper.oversample = "none";
	shaper.connect(ctx.destination);
	const pre = ctx.createGain();
	pre.gain.value = 1 / CLIP_RANGE;
	pre.connect(shaper);
	return pre;
}

export type Envelope = { t: Float64Array; v: Float64Array };

export function envelopeValue(env: Envelope, p: number): number {
	const { t, v } = env;
	const n = t.length;
	if (!n) return 1;
	if (!(p > t[0]!)) return v[0]!;
	if (p >= t[n - 1]!) return v[n - 1]!;
	const i = lastAtOrBefore(t, 0, n, p);
	const a = t[i]!;
	const b = t[i + 1]!;
	if (!(b > a)) return v[i + 1]!;
	return v[i]! + ((v[i + 1]! - v[i]!) * (p - a)) / (b - a);
}

function envelopeOf(points: [number, number][]): Envelope | null {
	const kept = points
		.filter(([t, v]) => Number.isFinite(t) && Number.isFinite(v))
		.map(([t, v], i) => ({ t, v: Math.max(0, v), i }))
		.sort((a, b) => a.t - b.t || a.i - b.i);
	if (!kept.length) return null;
	return {
		t: Float64Array.from(kept.map((k) => k.t)),
		v: Float64Array.from(kept.map((k) => k.v)),
	};
}

const EDGE = 1e-9;

function mergeEnvelopes(list: Envelope[]): Envelope | null {
	if (list.length < 2) return list[0] ?? null;
	const times = [...new Set(list.flatMap((e) => [...e.t]))].sort(
		(a, b) => a - b,
	);
	const product = (p: number) =>
		list.reduce((acc, e) => acc * envelopeValue(e, p), 1);
	const points: [number, number][] = [];
	for (const t of times) {
		const before = product(t - EDGE);
		const after = product(t);
		if (before !== after) points.push([t, before]);
		points.push([t, after]);
	}
	return envelopeOf(points);
}

type Sound = { duration: number };

export type PlanCue = {
	at: number;
	buffer: AudioBuffer;
	gain: number;
	loop: boolean;
	stop: number;
	fadeIn: number;
	fadeOut: number;
	rate: number;
};

export type PlanSpan = {
	from: number;
	to: number;
	rate: number;
	start: number;
	end: number;
	len: number;
};

export type MusicPiece = {
	start: number;
	offset: number;
	rate: number;
	loop: [number, number] | null;
	stop: number;
};

function finite(v: unknown, fallback: number): number {
	return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function positive(v: unknown, fallback: number): number {
	return typeof v === "number" && v > 0 && Number.isFinite(v) ? v : fallback;
}

export function fxLimit(plan: PlayPlan | null, raw: number): number {
	if (!plan) return Number.POSITIVE_INFINITY;
	return raw >= plan.at ? Number.NEGATIVE_INFINITY : plan.hitLimit;
}

export class PlayPlan {
	readonly lead: number;
	readonly hitLimit: number;
	readonly end: number;
	readonly gain: Envelope | null;
	readonly cues: PlanCue[];
	readonly at: number;
	readonly spans: PlanSpan[];
	readonly scriptEnd: number;

	constructor(
		plans: readonly AudioPlan[],
		lead: number,
		sound: (pid: string) => AudioBuffer | null,
	) {
		this.lead = Math.max(0, finite(lead, 0));
		const ends = plans.map((p) => finite(p.end, Number.POSITIVE_INFINITY));
		this.end = Math.min(Number.POSITIVE_INFINITY, ...ends);
		const script = plans.find((p) => p.script)?.script;
		this.at = script
			? finite(script.at, Number.POSITIVE_INFINITY)
			: Number.POSITIVE_INFINITY;
		const spans: PlanSpan[] = [];
		let start = this.at;
		if (script && Number.isFinite(start)) {
			for (const s of script.segments ?? []) {
				const from = finite(s.from, Number.NaN);
				const to = finite(s.to, Number.NaN);
				const rate = positive(s.rate, 1);
				const repeat =
					s.repeat === undefined
						? 1
						: s.repeat === Number.POSITIVE_INFINITY
							? Number.POSITIVE_INFINITY
							: finite(s.repeat, 0);
				if (!(to > from) || !(repeat > 0)) continue;
				const len = (to - from) / rate;
				const end = start + len * repeat;
				spans.push({ from, to, rate, start, end, len });
				start = end;
				if (!Number.isFinite(end)) break;
			}
		}
		this.spans = spans;
		this.scriptEnd = start;
		const hits = plans.map((p) =>
			finite(p.hitsUntil, Number.POSITIVE_INFINITY),
		);
		this.hitLimit = Math.min(this.at, ...hits);
		this.gain = mergeEnvelopes(
			plans
				.map((p) =>
					envelopeOf(
						(p.music ?? []).map((m) => [
							finite(m.at, Number.NaN),
							finite(m.gain, Number.NaN),
						]),
					),
				)
				.filter((e): e is Envelope => e !== null),
		);
		const cues: PlanCue[] = [];
		for (const p of plans) {
			for (const c of p.cues ?? []) {
				const buffer = sound(c.sound);
				const at = finite(c.at, Number.NaN);
				if (!buffer || !Number.isFinite(at)) continue;
				cues.push({
					at,
					buffer,
					gain: Math.max(0, finite(c.gain, 1)),
					loop: !!c.loop,
					stop:
						typeof c.stop === "number" && !Number.isNaN(c.stop)
							? c.stop
							: Number.POSITIVE_INFINITY,
					fadeIn: Math.max(0, finite(c.fadeIn, 0)),
					fadeOut: Math.max(0, finite(c.fadeOut, 0)),
					rate: positive(c.rate, 1),
				});
			}
		}
		this.cues = cues;
	}

	warp(p: number): number {
		if (!(p >= this.at)) return p;
		for (const s of this.spans) {
			if (p < s.end) return s.from + ((p - s.start) % s.len) * s.rate;
		}
		return p;
	}

	music(p0: number, offset: number, length: number): MusicPiece[] {
		const out: MusicPiece[] = [];
		if (p0 < this.at) {
			let start = p0;
			let src = p0 + offset;
			if (src < 0) {
				start = -offset;
				src = 0;
			}
			if (start < this.at && src < length) {
				out.push({ start, offset: src, rate: 1, loop: null, stop: this.at });
			}
		}
		for (const s of this.spans) {
			if (s.end <= p0) continue;
			const start = Math.max(p0, s.start);
			const lo = s.from + offset;
			const hi = Math.min(s.to + offset, length);
			if (lo < 0 || !(hi > lo)) continue;
			const phase = ((start - s.start) % s.len) * s.rate;
			out.push({
				start,
				offset: lo + phase,
				rate: s.rate,
				loop: s.end - s.start > s.len ? [lo, hi] : null,
				stop: s.end,
			});
		}
		return out;
	}

	cueEnd(c: PlanCue): number {
		const natural = c.loop
			? Number.POSITIVE_INFINITY
			: c.at + c.buffer.duration / c.rate;
		return Math.min(c.stop, natural);
	}

	cue(
		c: PlanCue,
		p0: number,
	): { start: number; offset: number; stop: number } | null {
		const dur = (c.buffer as Sound).duration;
		const end = this.cueEnd(c);
		if (!(dur > 0) || !(end > p0) || !(end > c.at)) return null;
		if (p0 <= c.at) return { start: c.at, offset: 0, stop: end };
		const e = (p0 - c.at) * c.rate;
		const offset = c.loop ? e % dur : e;
		if (offset >= dur) return null;
		return { start: p0, offset, stop: end };
	}

	cueGain(c: PlanCue): Envelope {
		const end = this.cueEnd(c);
		const fades = Number.isFinite(end) && c.fadeOut > 0;
		const value = (p: number) => {
			const a =
				c.fadeIn > 0 ? Math.min(Math.max((p - c.at) / c.fadeIn, 0), 1) : 1;
			const b = fades ? Math.min(Math.max((end - p) / c.fadeOut, 0), 1) : 1;
			return c.gain * a * b;
		};
		const times = [c.at];
		if (c.fadeIn > 0) times.push(c.at + c.fadeIn);
		if (fades) times.push(Math.max(c.at, end - c.fadeOut), end);
		const sorted = [...new Set(times)].sort((x, y) => x - y);
		return {
			t: Float64Array.from(sorted),
			v: Float64Array.from(sorted.map(value)),
		};
	}
}

export function automate(
	param: AudioParam,
	env: Envelope | null,
	p0: number,
	c0: number,
	speed: number,
) {
	param.cancelScheduledValues(0);
	if (!env) {
		param.setValueAtTime(1, c0);
		return;
	}
	param.setValueAtTime(envelopeValue(env, p0), c0);
	for (let i = 0; i < env.t.length; i++) {
		const t = env.t[i]!;
		if (t > p0) param.linearRampToValueAtTime(env.v[i]!, c0 + (t - p0) / speed);
	}
}

export function schedulePlan(o: {
	ctx: BaseAudioContext;
	plan: PlayPlan;
	music: AudioBuffer | null;
	bus: GainNode;
	sfx: AudioNode;
	p0: number;
	c0: number;
	speed: number;
	offset: number;
}): AudioNode[] {
	const { ctx, plan, music, bus, sfx, p0, c0, speed, offset } = o;
	const nodes: AudioNode[] = [];
	const when = (p: number) => c0 + (p - p0) / speed;
	const cap = Number.isFinite(plan.end)
		? plan.end
		: music
			? music.duration - offset
			: Number.POSITIVE_INFINITY;
	const stop = (src: AudioBufferSourceNode, at: number) => {
		const end = Math.min(at, cap);
		if (Number.isFinite(end)) src.stop(when(end));
	};
	automate(bus.gain, plan.gain, p0, c0, speed);
	if (music) {
		for (const piece of plan.music(p0, offset, music.duration)) {
			const src = ctx.createBufferSource();
			src.buffer = music;
			src.playbackRate.value = piece.rate * speed;
			if (piece.loop) {
				src.loop = true;
				src.loopStart = piece.loop[0];
				src.loopEnd = piece.loop[1];
			}
			src.connect(bus);
			src.start(when(piece.start), piece.offset);
			stop(src, piece.stop);
			nodes.push(src);
		}
	}
	for (const c of plan.cues) {
		const run = plan.cue(c, p0);
		if (!run) continue;
		const src = ctx.createBufferSource();
		src.buffer = c.buffer;
		src.loop = c.loop;
		src.playbackRate.value = c.rate * speed;
		const gain = ctx.createGain();
		automate(
			gain.gain,
			plan.cueGain(c),
			Math.max(p0, c.at),
			when(run.start),
			speed,
		);
		src.connect(gain).connect(sfx);
		src.start(when(run.start), run.offset);
		stop(src, run.stop);
		nodes.push(src, gain);
	}
	return nodes;
}

function clampHit(v: number, max = HIT_MAX): number {
	return Number.isFinite(v) ? Math.min(Math.max(v, 0), max) : 1;
}

export class AudioEngine {
	readonly ctx: Ctx;
	private readonly music: GainNode;
	private readonly bus: GainNode;
	private readonly hitsGain: GainNode;
	private readonly kindGain: GainNode[];
	private readonly sounds: AudioBuffer[];
	private buffer: AudioBuffer | null = null;
	private src: AudioBufferSourceNode | null = null;
	private queued: { node: AudioBufferSourceNode; at: number }[] = [];
	private startCtx = 0;
	private startPos = 0;
	private cursor = 0;
	private running = false;
	private rate = 1;
	private hitVolume = 1;
	private readonly mix = [1, 1, 1];
	private plan: PlayPlan | null = null;
	private planNodes: AudioNode[] = [];
	private floor = 0;

	constructor() {
		this.ctx = new AudioContext({ latencyHint: "interactive" }) as Ctx;
		const out = limiter(this.ctx);
		this.music = this.ctx.createGain();
		this.music.gain.value = MUSIC_GAIN;
		this.music.connect(out);
		this.bus = this.ctx.createGain();
		this.bus.connect(this.music);
		this.hitsGain = this.ctx.createGain();
		this.hitsGain.gain.value = HIT_GAIN;
		this.hitsGain.connect(out);
		this.kindGain = Array.from({ length: SOUND_KINDS }, () => {
			const g = this.ctx.createGain();
			g.connect(this.hitsGain);
			return g;
		});
		this.sounds = hitSounds(this.ctx);
	}

	get playing() {
		return this.running;
	}

	get musicBuffer(): AudioBuffer | null {
		return this.buffer;
	}

	get hitLevel(): number {
		return this.hitVolume;
	}

	get hitMix(): number[] {
		return [...this.mix];
	}

	get duration() {
		return this.buffer?.duration ?? 0;
	}

	setSpeed(rate: number) {
		this.rate = Math.min(Math.max(rate, 0.25), 2);
	}

	setHitVolume(v: number) {
		this.hitVolume = clampHit(v);
		this.hitsGain.gain.setTargetAtTime(
			this.hitVolume * HIT_GAIN,
			this.ctx.currentTime,
			0.01,
		);
	}

	setHitMix(kind: number, v: number) {
		const g = this.kindGain[kind];
		if (!g) return;
		this.mix[kind] = clampHit(v, 1);
		g.gain.setTargetAtTime(this.mix[kind]!, this.ctx.currentTime, 0.01);
	}

	preview(kind: number) {
		const buffer = this.sounds[kind];
		const g = this.kindGain[kind];
		if (!buffer || !g) return;
		this.unlock();
		const node = this.ctx.createBufferSource();
		node.buffer = buffer;
		node.connect(g);
		node.start();
	}

	setMusic(buffer: AudioBuffer | null) {
		this.buffer = buffer;
	}

	setPlan(plan: PlayPlan | null) {
		this.plan = plan;
		this.floor = plan ? -plan.lead : 0;
		if (!this.running && this.startPos < this.floor) this.startPos = this.floor;
	}

	get start(): number {
		return this.floor;
	}

	unlock() {
		if (this.ctx.state === "suspended") void this.ctx.resume();
	}

	private heard(): number {
		const ctx = this.ctx;
		const ts = ctx.getOutputTimestamp?.();
		if (ts?.contextTime && ts.performanceTime) {
			return ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
		}
		return ctx.currentTime - (ctx.outputLatency ?? ctx.baseLatency ?? 0);
	}

	position(): number {
		if (!this.running) return this.startPos;
		return Math.max(
			this.startPos,
			this.startPos + (this.heard() - this.startCtx) * this.rate,
		);
	}

	play(from: number, hits: Hits | null, offset: number) {
		this.halt();
		this.unlock();
		const at = this.ctx.currentTime + LEAD;
		const pos = Math.max(this.floor, from);
		if (this.plan) {
			this.planNodes = schedulePlan({
				ctx: this.ctx,
				plan: this.plan,
				music: this.buffer,
				bus: this.bus,
				sfx: this.music,
				p0: pos - offset,
				c0: at,
				speed: this.rate,
				offset,
			});
		} else if (this.buffer && pos < this.buffer.duration) {
			const src = this.ctx.createBufferSource();
			src.buffer = this.buffer;
			src.playbackRate.value = this.rate;
			src.connect(this.music);
			src.start(at, pos);
			this.src = src;
		}
		this.startCtx = at;
		this.startPos = pos;
		this.running = true;
		this.cursor = hits ? firstAtOrAfter(hits.t, pos - offset) : 0;
	}

	pause() {
		const pos = this.position();
		this.halt();
		this.startPos = pos;
	}

	seek(pos: number) {
		this.halt();
		this.startPos = Math.max(this.floor, pos);
	}

	private halt() {
		if (this.src) {
			try {
				this.src.stop();
			} catch {}
			this.src.disconnect();
			this.src = null;
		}
		for (const q of this.queued) {
			try {
				q.node.stop();
			} catch {}
			q.node.disconnect();
		}
		this.queued = [];
		for (const node of this.planNodes) {
			if (node instanceof AudioScheduledSourceNode) {
				try {
					node.stop();
				} catch {}
			}
			node.disconnect();
		}
		this.planNodes = [];
		this.running = false;
	}

	schedule(hits: Hits, offset: number) {
		if (!this.running) return;
		const now = this.ctx.currentTime;
		if (this.queued.length) {
			let keep = 0;
			for (const q of this.queued) {
				if (q.at > now - 0.2) this.queued[keep++] = q;
				else q.node.disconnect();
			}
			this.queued.length = keep;
		}
		const horizon =
			this.startPos + (now + LOOKAHEAD - this.startCtx) * this.rate;
		const n = hits.t.length;
		const limit = this.plan ? this.plan.hitLimit : Number.POSITIVE_INFINITY;
		while (this.cursor < n && hits.t[this.cursor]! + offset < horizon) {
			const i = this.cursor++;
			if (hits.t[i]! >= limit) {
				this.cursor = n;
				break;
			}
			const kind = hits.sound[i]!;
			if (!this.hitVolume || !this.mix[kind]) continue;
			const at =
				this.startCtx + (hits.t[i]! + offset - this.startPos) / this.rate;
			if (at < now) continue;
			const node = this.ctx.createBufferSource();
			node.buffer = this.sounds[kind] ?? null;
			node.connect(this.kindGain[kind] ?? this.hitsGain);
			node.start(at);
			this.queued.push({ node, at });
		}
	}

	async decode(data: ArrayBuffer): Promise<AudioBuffer> {
		return this.ctx.decodeAudioData(data);
	}

	close() {
		this.halt();
		void this.ctx.close().catch(() => undefined);
	}
}
