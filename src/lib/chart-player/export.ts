import {
	AudioBufferSource,
	BufferTarget,
	CanvasSource,
	getFirstEncodableAudioCodec,
	getFirstEncodableVideoCodec,
	Mp4OutputFormat,
	Output,
	QUALITY_HIGH,
} from "mediabunny";
import { AreaBuilder } from "./areas";
import {
	fxLimit,
	HIT_GAIN,
	hitSounds,
	limiter,
	MUSIC_GAIN,
	type PlayPlan,
	schedulePlan,
} from "./audio";
import type { CompiledChart } from "./chart";
import { comboAt, judgeTimes } from "./combo";
import { FrameBuilder } from "./frame";
import {
	type AreaFrame,
	type Backdrop,
	type CaptionText,
	ChartRenderer,
	type SceneFx,
} from "./gl";

const RATE = 48000;

export type ExportFx = SceneFx & {
	frame(t: number, time: number, w: number, h: number): void;
	dispose(): void;
};

export type ExportFirstPlay = {
	lead: number;
	plan: PlayPlan;
	create: (gl: WebGL2RenderingContext) => ExportFx;
};

export type ExportJob = {
	chart: CompiledChart;
	music: AudioBuffer | null;
	backdrop: Backdrop | null;
	caption: CaptionText | null;
	duration: number;
	hitVolume: number;
	hitMix: number[];
	chordColors: boolean;
	noise: boolean;
	noteScale: number;
	combo: boolean;
	firstPlay?: ExportFirstPlay | null;
	width: number;
	height: number;
	fps: number;
	signal: AbortSignal;
	onProgress: (done: number) => void;
};

async function mix(job: ExportJob): Promise<AudioBuffer> {
	const ctx = new OfflineAudioContext(
		2,
		Math.max(1, Math.ceil(job.duration * RATE)),
		RATE,
	);
	const out = limiter(ctx);
	const fp = job.firstPlay ?? null;
	const lead = fp ? fp.lead : 0;
	const limit = fp ? fp.plan.hitLimit : Number.POSITIVE_INFINITY;
	if (fp) {
		const gain = ctx.createGain();
		gain.gain.value = MUSIC_GAIN;
		gain.connect(out);
		const bus = ctx.createGain();
		bus.connect(gain);
		schedulePlan({
			ctx,
			plan: fp.plan,
			music: job.music,
			bus,
			sfx: gain,
			p0: -lead - job.chart.offset,
			c0: 0,
			speed: 1,
			offset: job.chart.offset,
		});
	} else if (job.music) {
		const src = ctx.createBufferSource();
		src.buffer = job.music;
		const gain = ctx.createGain();
		gain.gain.value = MUSIC_GAIN;
		src.connect(gain).connect(out);
		src.start(0);
	}
	if (job.hitVolume > 0) {
		const sounds = hitSounds(ctx);
		const master = ctx.createGain();
		master.gain.value = job.hitVolume * HIT_GAIN;
		master.connect(out);
		const kinds = sounds.map((_, k) => {
			const g = ctx.createGain();
			g.gain.value = job.hitMix[k] ?? 1;
			g.connect(master);
			return g;
		});
		const { t, sound } = job.chart.hits;
		for (let i = 0; i < t.length; i++) {
			if (t[i]! >= limit) break;
			const at = t[i]! + job.chart.offset + lead;
			const kind = sound[i]!;
			if (at < 0 || at >= job.duration || !(job.hitMix[kind] ?? 1)) continue;
			const node = ctx.createBufferSource();
			node.buffer = sounds[kind] ?? null;
			node.connect(kinds[kind] ?? master);
			node.start(at);
		}
	}
	return ctx.startRendering();
}

function stopped(signal: AbortSignal) {
	if (signal.aborted) throw new DOMException("cancelled", "AbortError");
}

export async function exportVideo(job: ExportJob): Promise<Blob> {
	const format = new Mp4OutputFormat({ fastStart: "in-memory" });
	const videoCodec = await getFirstEncodableVideoCodec(
		format.getSupportedVideoCodecs(),
		{ width: job.width, height: job.height, quality: QUALITY_HIGH },
	);
	if (!videoCodec) throw new Error("video codec");
	const audioCodec = await getFirstEncodableAudioCodec(
		format.getSupportedAudioCodecs(),
	);
	stopped(job.signal);
	const canvas = document.createElement("canvas");
	canvas.width = job.width;
	canvas.height = job.height;
	const renderer = new ChartRenderer(canvas, { preserve: true, labels: true });
	renderer.setBackdrop(job.backdrop);
	renderer.setCaption(job.caption);
	renderer.setNoteScale(job.noteScale);
	const fp = job.firstPlay ?? null;
	let fx: ExportFx | null = null;
	const frame = new FrameBuilder(job.chart);
	const judged = judgeTimes(job.chart);
	frame.chordColors = job.chordColors;
	frame.noteScale = job.noteScale;
	const areas =
		job.noise && job.chart.areas.count
			? new AreaBuilder(job.chart.areas)
			: null;
	const af: AreaFrame | null = areas
		? { data: areas.data, counts: areas.counts, time: 0 }
		: null;
	const output = new Output({ format, target: new BufferTarget() });
	const video = new CanvasSource(canvas, {
		codec: videoCodec,
		quality: QUALITY_HIGH,
	});
	output.addVideoTrack(video, { frameRate: job.fps });
	const audio = audioCodec
		? new AudioBufferSource({ codec: audioCodec, quality: QUALITY_HIGH })
		: null;
	if (audio) output.addAudioTrack(audio);
	try {
		if (fp) {
			fx = fp.create(renderer.context);
			renderer.setFx(fx);
		}
		const lead = fp ? fp.lead : 0;
		const view = renderer.viewSize();
		const soundJob = audio ? mix(job) : null;
		soundJob?.catch(() => undefined);
		stopped(job.signal);
		await output.start();
		const total = Math.max(1, Math.ceil(job.duration * job.fps));
		for (let i = 0; i < total; i++) {
			stopped(job.signal);
			const pos = i / job.fps;
			const raw = pos - lead - job.chart.offset;
			const ct = fp ? fp.plan.warp(raw) : raw;
			const t = Math.max(0, ct);
			fx?.frame(ct, pos, view.w, view.h);
			frame.fxUntil = fxLimit(fp ? fp.plan : null, raw);
			const n = frame.build(t);
			const shown = areas ? areas.build(t) : 0;
			if (af) af.time = t;
			renderer.setCombo(
				job.combo ? comboAt(judged, raw, fp?.plan.hitLimit) : 0,
			);
			renderer.draw(frame.data, n, frame.stats, af && shown ? af : undefined);
			await video.add(pos, 1 / job.fps);
			if (i % 15 === 0) job.onProgress(i / total);
		}
		if (audio && soundJob) {
			const sound = await soundJob;
			stopped(job.signal);
			await audio.add(sound);
		}
		await output.finalize();
		job.onProgress(1);
	} catch (err) {
		await output.cancel().catch(() => undefined);
		throw err;
	} finally {
		fx?.dispose();
		renderer.dispose();
	}
	const buffer = output.target.buffer;
	if (!buffer) throw new Error("video empty");
	return new Blob([buffer], { type: "video/mp4" });
}
