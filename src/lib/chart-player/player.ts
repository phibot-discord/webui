import { evictOldest } from "@/phi/lib/lru";
import { AreaBuilder } from "./areas";
import { AudioEngine, fxLimit, PlayPlan } from "./audio";
import { type CompiledChart, withoutNotes } from "./chart";
import { comboAt, judgeTimes } from "./combo";
import { noiseSpans, noteWeights, type Span } from "./density";
import type { FirstPlayBundle, FirstPlayEngine } from "./firstplay/engine";
import type { FirstPlaySource } from "./firstplay/types";
import { FrameBuilder, NOTE_SCALE_MAX, NOTE_SCALE_MIN } from "./frame";
import { type AreaFrame, type CaptionText, ChartRenderer } from "./gl";
import { fetchBytes, loadBackdrop, loadChart } from "./load";
import { Pacer } from "./pacer";

export type AudioState =
	| { kind: "loading"; progress: number }
	| { kind: "ready" }
	| { kind: "failed" };

export type PlayerEvents = {
	onTime: (pos: number, duration: number) => void;
	onPlaying: (playing: boolean) => void;
	onAudio: (state: AudioState) => void;
	onCombo?: (combo: number) => void;
};

export type PlayerSource = { chart: string; pack: boolean; music?: string };

const DECODED_KEPT = 1;

const EMPTY = new Float32Array(0);
const NO_LAYERS = { lines: 0, notes: 0 };
const TAIL = 2;
const SCALES = [1, 0.8, 0.65, 0.5];

export function clampNoteScale(v: number): number {
	return Number.isFinite(v)
		? Math.min(Math.max(v, NOTE_SCALE_MIN), NOTE_SCALE_MAX)
		: 1;
}

export class ChartPlayer {
	private readonly renderer: ChartRenderer;
	private readonly audio: AudioEngine;
	private readonly observer: ResizeObserver;
	private readonly seen: IntersectionObserver;
	private chart: CompiledChart | null = null;
	private base: CompiledChart | null = null;
	private frame: FrameBuilder | null = null;
	private areas: AreaBuilder | null = null;
	private chordColors = false;
	private noteScale = 1;
	private backdrop: HTMLCanvasElement | null = null;
	private backdropUrl = "";
	private backdropJob = 0;
	private caption: CaptionText | null = null;
	private areaFrame: AreaFrame | null = null;
	private level = 0;
	private lastTs = 0;
	private visible = true;
	private dirty = true;
	private readonly pacer = new Pacer();
	private musicJob: Promise<boolean> = Promise.resolve(false);
	private noise = true;
	private readonly decoded = new Map<string, Promise<AudioBuffer | null>>();
	private wanted = "";
	private current = "";
	private shownProgress = -1;
	private raf = 0;
	private job = 0;
	private disposed = false;
	private fx: FirstPlayEngine | null = null;
	private fxMake: ((gl: WebGL2RenderingContext) => FirstPlayEngine) | null =
		null;
	private fxJob = 0;
	private fxModule: typeof import("./firstplay/engine") | null = null;
	private plan: PlayPlan | null = null;
	private lead = 0;
	private judged: Float64Array = new Float64Array(0);
	private comboOn = false;
	private comboShown = -1;

	constructor(
		private readonly canvas: HTMLCanvasElement,
		private readonly events: PlayerEvents,
	) {
		this.renderer = new ChartRenderer(canvas);
		this.audio = new AudioEngine();
		this.observer = new ResizeObserver(() => this.fit());
		this.observer.observe(canvas);
		this.seen = new IntersectionObserver((entries) => {
			const visible = entries.some((e) => e.isIntersecting);
			if (visible === this.visible) return;
			this.visible = visible;
			if (visible) this.request();
		});
		this.seen.observe(canvas);
		this.fit();
	}

	private span(): number {
		const chart = this.chart;
		const end = this.plan?.end ?? Number.POSITIVE_INFINITY;
		if (chart && Number.isFinite(end)) return Math.max(0, end + chart.offset);
		if (this.audio.duration) return this.audio.duration;
		return chart ? chart.end + chart.offset + TAIL : 0;
	}

	get duration(): number {
		return this.span() + this.lead;
	}

	get firstPlayActive(): boolean {
		return this.fx !== null;
	}

	get preRoll(): number {
		return this.lead;
	}

	get playing(): boolean {
		return this.audio.playing;
	}

	get ready(): boolean {
		return this.chart !== null;
	}

	get timing(): {
		times: Float64Array;
		offset: number;
		weights: Float32Array;
		spans: Span[];
	} | null {
		const chart = this.chart;
		return chart
			? {
					times: chart.notes.time,
					offset: chart.offset + this.lead,
					weights: noteWeights(chart),
					spans: noiseSpans(chart),
				}
			: null;
	}

	get hasNoise(): boolean {
		return (this.chart?.areas.count ?? 0) > 0;
	}

	unlock() {
		this.audio.unlock();
	}

	private decodeOnce(
		key: string,
		bytes: () => Promise<ArrayBuffer>,
	): Promise<AudioBuffer | null> {
		const job: Promise<AudioBuffer | null> =
			this.decoded.get(key) ??
			bytes()
				.then((b) => this.audio.decode(b))
				.catch(() => null)
				.then((buffer) => {
					if (!buffer && this.decoded.get(key) === job) {
						this.decoded.delete(key);
					}
					return buffer;
				});
		this.decoded.delete(key);
		this.decoded.set(key, job);
		evictOldest(this.decoded, DECODED_KEPT);
		return job;
	}

	private async applyMusic(
		key: string,
		job: Promise<AudioBuffer | null>,
	): Promise<boolean> {
		this.wanted = key;
		const buffer = await job;
		if (this.disposed || this.wanted !== key) return false;
		if (this.current !== key) {
			this.current = key;
			const pos = this.audio.position();
			const playing = this.audio.playing;
			this.audio.setMusic(buffer);
			if (playing && this.chart) {
				this.audio.play(pos, this.chart.hits, this.chart.offset);
			}
			if (!buffer) this.current = "";
		}
		this.events.onAudio(buffer ? { kind: "ready" } : { kind: "failed" });
		this.request();
		return buffer !== null;
	}

	loadMusic(url: string): Promise<boolean> {
		if (!this.decoded.has(url)) {
			this.shownProgress = 0;
			this.events.onAudio({ kind: "loading", progress: 0 });
		}
		return this.applyMusic(
			url,
			this.decodeOnce(url, () =>
				fetchBytes(url, (done, total) => {
					if (!total || this.wanted !== url) return;
					const pct = Math.floor((done / total) * 100);
					if (pct === this.shownProgress) return;
					this.shownProgress = pct;
					this.events.onAudio({ kind: "loading", progress: pct / 100 });
				}),
			),
		);
	}

	async loadSource(
		source: PlayerSource,
	): Promise<{ music: Promise<boolean> } | null> {
		const job = ++this.job;
		const early = source.music ? this.loadMusic(source.music) : null;
		let loaded: Awaited<ReturnType<typeof loadChart>>;
		try {
			loaded = await loadChart(source.chart, source.pack);
		} catch (err) {
			if (job !== this.job || this.disposed) return null;
			throw err;
		}
		const { chart, music } = loaded;
		if (job !== this.job || this.disposed) return null;
		this.base = chart;
		this.chart = chart;
		this.fxJob++;
		this.dropFirstPlay();
		this.showChart(chart);
		this.areas = chart.areas.count ? new AreaBuilder(chart.areas) : null;
		this.areaFrame = this.areas
			? { data: this.areas.data, counts: this.areas.counts, time: 0 }
			: null;
		if (this.audio.playing) {
			this.audio.play(this.audio.position(), chart.hits, chart.offset);
		}
		this.request();
		if (early) {
			this.musicJob = early;
			return { music: early };
		}
		if (music) {
			const bytes = music;
			this.musicJob = this.applyMusic(
				source.chart,
				this.decodeOnce(source.chart, async () => bytes),
			);
			return { music: this.musicJob };
		}
		this.wanted = "";
		this.current = "";
		this.audio.setMusic(null);
		this.events.onAudio({ kind: "failed" });
		this.musicJob = Promise.resolve(false);
		return { music: this.musicJob };
	}

	async loadBackdrop(url: string) {
		if (url === this.backdropUrl) return;
		this.backdropUrl = url;
		const job = ++this.backdropJob;
		const img = await loadBackdrop(url);
		if (this.disposed || job !== this.backdropJob) return;
		if (!img) this.backdropUrl = "";
		this.backdrop = img;
		this.renderer.setBackdrop(img);
		this.request();
	}

	setCaption(text: CaptionText | null) {
		this.caption = text;
		this.renderer.setCaption(text);
	}

	async setFirstPlay(source: FirstPlaySource | null): Promise<void> {
		const job = ++this.fxJob;
		if (!source?.mods.length) {
			this.dropFirstPlay();
			return;
		}
		try {
			const mod = await import("./firstplay/engine");
			this.fxModule = mod;
			if (job !== this.fxJob || this.disposed) return;
			const bundle: FirstPlayBundle = await mod.loadFirstPlay(
				source,
				this.audio.ctx,
			);
			if (job !== this.fxJob || this.disposed) return;
			const make = (gl: WebGL2RenderingContext) =>
				new mod.FirstPlayEngine(bundle, gl);
			const engine = make(this.renderer.context);
			this.dropFirstPlay(false);
			this.fx = engine;
			this.fxMake = make;
			this.renderer.setFx(engine);
			const drop = engine.drop();
			if (drop && this.base) this.showChart(withoutNotes(this.base, drop));
			this.applyPlan(
				new PlayPlan(engine.plans, engine.lead, (pid) => engine.sound(pid)),
			);
		} catch (err) {
			if (job !== this.fxJob || this.disposed) return;
			this.dropFirstPlay();
			throw err;
		}
	}

	private showChart(chart: CompiledChart) {
		this.chart = chart;
		this.judged = judgeTimes(chart);
		this.frame = new FrameBuilder(chart);
		this.frame.chordColors = this.chordColors;
		this.frame.noteScale = this.noteScale;
	}

	private dropFirstPlay(replan = true) {
		const fx = this.fx;
		this.fx = null;
		this.fxMake = null;
		if (fx) {
			this.renderer.setFx(null);
			fx.dispose();
		}
		if (this.base && this.chart !== this.base) this.showChart(this.base);
		if (replan && this.plan) this.applyPlan(null);
	}

	private applyPlan(plan: PlayPlan | null) {
		const pos = this.audio.position();
		const atStart = pos <= this.audio.start + 1e-3;
		this.plan = plan;
		this.lead = plan?.lead ?? 0;
		this.audio.setPlan(plan);
		const next = Math.min(
			Math.max(atStart ? -this.lead : pos, -this.lead),
			Math.max(this.span(), 0),
		);
		const chart = this.chart;
		if (this.audio.playing && chart) {
			this.audio.play(next, chart.hits, chart.offset);
		} else {
			this.audio.seek(next);
		}
		this.request();
	}

	async exportVideo(opts: {
		width: number;
		height: number;
		fps: number;
		signal: AbortSignal;
		onProgress: (done: number) => void;
	}): Promise<Blob> {
		const chart = this.chart;
		if (!chart) throw new Error("no chart");
		this.pause();
		const [{ exportVideo }] = await Promise.all([
			import("./export"),
			this.musicJob,
		]);
		if (this.chart !== chart) throw new Error("chart changed");
		return exportVideo({
			chart,
			music: this.audio.musicBuffer,
			backdrop: this.backdrop,
			caption: this.caption,
			duration: this.duration,
			hitVolume: this.audio.hitLevel,
			hitMix: this.audio.hitMix,
			chordColors: this.chordColors,
			noise: this.noise,
			noteScale: this.noteScale,
			combo: this.comboOn,
			firstPlay:
				this.fxMake && this.plan
					? { lead: this.lead, plan: this.plan, create: this.fxMake }
					: null,
			...opts,
		});
	}

	play() {
		const chart = this.chart;
		if (!chart || this.disposed) return;
		let from = this.audio.position();
		if (from >= this.span() - 0.05) from = this.audio.start;
		this.audio.play(from, chart.hits, chart.offset);
		this.events.onPlaying(true);
		this.request();
	}

	pause() {
		if (!this.audio.playing) return;
		this.audio.pause();
		this.events.onPlaying(false);
		this.request();
	}

	toggle() {
		if (this.audio.playing) this.pause();
		else this.play();
	}

	seek(pos: number) {
		const p = Math.min(
			Math.max(this.audio.start, pos - this.lead),
			this.span(),
		);
		if (this.audio.playing && this.chart) {
			this.audio.play(p, this.chart.hits, this.chart.offset);
		} else {
			this.audio.seek(p);
		}
		this.request();
	}

	skip(by: number) {
		this.seek(this.audio.position() + this.lead + by);
	}

	setHitVolume(v: number) {
		this.audio.setHitVolume(v);
	}

	setHitMix(kind: number, v: number) {
		this.audio.setHitMix(kind, v);
	}

	previewHit(kind: number) {
		this.audio.preview(kind);
	}

	setSpeed(rate: number) {
		const chart = this.chart;
		const pos = this.audio.position();
		this.audio.setSpeed(rate);
		if (this.audio.playing && chart)
			this.audio.play(pos, chart.hits, chart.offset);
		this.request();
	}

	setNoise(on: boolean) {
		this.noise = on;
		this.request();
	}

	setCombo(on: boolean) {
		this.comboOn = on;
		this.request();
	}

	setChordColors(on: boolean) {
		this.chordColors = on;
		if (this.frame) this.frame.chordColors = on;
		this.request();
	}

	setNoteScale(v: number) {
		this.noteScale = clampNoteScale(v);
		if (this.frame) this.frame.noteScale = this.noteScale;
		this.renderer.setNoteScale(this.noteScale);
		this.request();
	}

	private fit() {
		const dpr =
			Math.min(2, window.devicePixelRatio || 1) * (SCALES[this.level] ?? 1);
		const box = this.canvas.getBoundingClientRect();
		const w = Math.max(1, Math.round(box.width * dpr));
		const h = Math.max(1, Math.round(box.height * dpr));
		if (this.canvas.width !== w || this.canvas.height !== h) {
			this.canvas.width = w;
			this.canvas.height = h;
		}
		this.request();
	}

	private request() {
		this.dirty = true;
		this.queue();
	}

	private queue() {
		if (!this.raf && !this.disposed) {
			this.raf = requestAnimationFrame(this.tick);
		}
	}

	private pace(ts: number) {
		const last = this.lastTs;
		this.lastTs = ts;
		if (!last || !this.audio.playing) return;
		const step = this.pacer.step(ts - last);
		if (step < 0 && this.level < SCALES.length - 1) {
			this.level++;
			this.fit();
		} else if (step > 0 && this.level > 0) {
			this.level--;
			this.fit();
		}
	}

	private tick = (ts: number) => {
		this.raf = 0;
		if (this.disposed) return;
		const end = this.span();
		let pos = this.audio.position();
		if (this.audio.playing && end > 0 && pos >= end) {
			this.audio.pause();
			this.audio.seek(end);
			pos = end;
			this.events.onPlaying(false);
		}
		if (this.visible) {
			this.pace(ts);
			this.render(pos);
			this.dirty = false;
		} else {
			this.lastTs = 0;
		}
		this.events.onTime(pos + this.lead, end + this.lead);
		if (this.audio.playing) {
			if (this.chart) this.audio.schedule(this.chart.hits, this.chart.offset);
			this.queue();
		} else if (this.dirty && this.visible) {
			this.queue();
		}
	};

	private render(pos: number) {
		const { chart, frame, areas, fx } = this;
		const raw = chart ? pos - chart.offset : 0;
		const ct = this.plan ? this.plan.warp(raw) : raw;
		const t = chart ? Math.max(0, ct) : 0;
		if (fx) {
			const view = this.renderer.viewSize();
			fx.frame(ct, pos + this.lead, view.w, view.h);
		}
		if (frame) frame.fxUntil = fxLimit(this.plan, raw);
		const count = chart && frame ? frame.build(t) : 0;
		const shown = areas && this.noise ? areas.build(t) : 0;
		const af = this.areaFrame;
		if (af) af.time = t;
		const combo =
			chart && this.comboOn
				? comboAt(this.judged, raw, this.plan?.hitLimit)
				: 0;
		this.renderer.setCombo(combo);
		if (combo !== this.comboShown) {
			this.comboShown = combo;
			this.events.onCombo?.(combo);
		}
		this.renderer.draw(
			frame ? frame.data : EMPTY,
			count,
			frame ? frame.stats : NO_LAYERS,
			af && shown ? af : undefined,
		);
	}

	dispose() {
		this.disposed = true;
		if (this.raf) cancelAnimationFrame(this.raf);
		this.raf = 0;
		this.observer.disconnect();
		this.seen.disconnect();
		this.fxJob++;
		this.fx?.dispose();
		this.fx = null;
		this.fxModule?.releaseFirstPlay();
		this.audio.close();
		this.renderer.dispose();
	}
}
