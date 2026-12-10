import type { ModData } from "../../data";
import type {
	FxContext,
	FxFrame,
	FxMod,
	ModEnv,
	ModFactory,
	NoteInfo,
} from "../../engine";
import { Curve } from "../../track";
import type { AudioCue, AudioPlan, CurveData } from "../../types";
import {
	audioSource,
	type Clip,
	type Color,
	clamp01,
	collect,
	color,
	num,
	pidOf,
	scriptData,
} from "./common";
import { HpModel, type HpRule, hpState, shareHp } from "./hp";

type Phase = 1 | 2;

const PERFECT = 0.4;
const SCENE_DELAY = 1.5;
const FADE_MUSIC = 1;
const AUDIO_LENGTH = 146.94;
const OUTRO_LEAD = 6.5;
const OUTRO = 1.8;
const LOCK_COLOR: Color = [0.25, 0.9529412, 1, 1];

const FIRST: Record<string, [number, number, number, number]> = {
	EZ: [0.9, 0.001628459272, 0.012, 0.025956284153],
	HD: [0.7, 0.001835141443, 0.013, 0.025956284153],
	IN: [0.6, 0.002103500983, 0.015, 0.025956284153],
};

const SECOND: Record<string, [number, number]> = {
	EZ: [0.000284977021, 0.0048],
	HD: [0.000576304506, 0.0052],
	IN: [0.000897002881, 0.006],
};

function rule(
	phase: Phase,
	level: string,
	eff: Record<string, unknown>,
): HpRule {
	const cover = (eff.coverEffectCurve as CurveData | undefined) ?? null;
	const startColor = color(eff.startColor, [1, 1, 1, 1]);
	const endColor = color(eff.endColor, [0.75, 0, 0, 1]);
	if (phase === 1) {
		const [begin, timeAffect, basic, decay] = FIRST[level] ?? [0, 0, 0, 0];
		return {
			coverStart: 82.10526,
			start: 101.6842,
			coverSpan: 19.578934,
			colourSpan: 39.789497,
			lock: Number.POSITIVE_INFINITY,
			begin,
			timeAffect,
			judge: (tau) => basic * Math.max(0, 1 - decay * tau) * PERFECT,
			startColor,
			endColor,
			lockColor: LOCK_COLOR,
			cover,
		};
	}
	const [timeAffect, perfect] = SECOND[level] ?? [0, 0];
	return {
		coverStart: 21.47368,
		start: 40.421051,
		coverSpan: 18.94737,
		colourSpan: 61.263145,
		lock: 101.6842,
		begin: 1,
		timeAffect,
		judge: () => perfect,
		startColor,
		endColor,
		lockColor: LOCK_COLOR,
		cover,
	};
}

type Flash = {
	crash: Clip | null;
	curve: Curve;
	duration: number;
	red: Color;
};

function flashOf(data: ModData, eff: Record<string, unknown>): Flash {
	const go = pidOf(eff.redFlash);
	const src = data.component(go, "AudioSource");
	const crash = src ? audioSource(data, { $: src[0] }) : null;
	let curve: CurveData | null = null;
	let duration = 1;
	let red: Color = [0.75, 0, 0, 1];
	for (const child of data.children(go)) {
		const tw = data.component(child, "TweenInfo");
		if (!tw) continue;
		curve = (tw[1].data.curve as CurveData | undefined) ?? null;
		duration = num(tw[1].data.duration, 1) || 1;
		const img = data.ref(tw[1].data.targetComponent);
		red = color(img?.data.m_Color, red);
	}
	return { crash, curve: new Curve(curve), duration, red };
}

type Lock = {
	curve: Curve;
	time: number;
	max: number;
	color: Color;
};

class Retribution implements FxMod {
	private readonly model: HpModel;
	private readonly state = hpState();
	private readonly flash: Flash;
	private readonly lock: Lock | null;
	private readonly tint: Color = [0, 0, 0, 1];

	constructor(
		data: ModData,
		private readonly env: ModEnv,
		phase: Phase,
	) {
		const eff = scriptData(
			data,
			phase === 1 ? "RetributionEffect" : "RetributionEffectSecondPhase",
		);
		this.model = new HpModel(env, rule(phase, env.level, eff));
		shareHp(env, this.model);
		this.flash = flashOf(data, eff);
		this.lock =
			phase === 2
				? {
						curve: new Curve(
							(eff.lockAnimCurve as CurveData | undefined) ?? null,
						),
						time: num(eff.lockColorAnimTime, 1) || 1,
						max: num(eff.lockAnimMaxAlpha, 0.5),
						color: color(
							data.ref(eff.lockAnimImage)?.data.m_Color,
							[0.5707547, 0.9709191, 1, 0],
						),
					}
				: null;
	}

	needs(): string[] {
		return this.flash.crash ? [this.flash.crash.pid] : [];
	}

	drop(note: NoteInfo): boolean {
		collect(this.env, this, note);
		return false;
	}

	frame(t: number, out: FxFrame) {
		const st = this.model.at(t, this.state);
		out.backdrop *= st.backdrop;
		out.caption *= st.caption;
	}

	private cover(ctx: FxContext, c: Color) {
		ctx.rect({
			x: 0,
			y: 0,
			w: 2 * ctx.world.halfW + 0.2,
			h: 2 * ctx.world.halfH + 0.2,
			color: c,
		});
	}

	top(ctx: FxContext, t: number) {
		const death = this.model.death();
		const tint = this.tint;
		if (death !== null && t >= death) {
			tint[0] = 0;
			tint[1] = 0;
			tint[2] = 0;
			tint[3] = 1;
			this.cover(ctx, tint);
			const p = (t - death) / this.flash.duration;
			if (p < 1) {
				const red = this.flash.red;
				tint[0] = red[0];
				tint[1] = red[1];
				tint[2] = red[2];
				tint[3] = red[3] * clamp01(1 - this.flash.curve.evaluate(p));
				this.cover(ctx, tint);
			}
			return;
		}
		const lock = this.lock;
		const at = this.model.rule.lock;
		if (!lock || !(t > at)) return;
		const p = (t - at) / lock.time;
		if (p < 1) {
			tint[0] = lock.color[0];
			tint[1] = lock.color[1];
			tint[2] = lock.color[2];
			tint[3] = clamp01((1 - lock.curve.evaluate(p)) * lock.max);
			this.cover(ctx, tint);
		}
		const fade = clamp01((t - (AUDIO_LENGTH - OUTRO_LEAD)) / OUTRO);
		if (fade > 0) {
			tint[0] = 0;
			tint[1] = 0;
			tint[2] = 0;
			tint[3] = fade;
			this.cover(ctx, tint);
		}
	}

	audio(): AudioPlan {
		const model = this.model;
		const crash = this.flash.crash;
		return {
			get cues(): AudioCue[] {
				const death = model.death();
				if (death === null || !crash) return [];
				return [{ at: death, sound: crash.pid, gain: crash.volume }];
			},
			get music() {
				const death = model.death();
				if (death === null) return undefined;
				return [
					{ at: death, gain: 1 },
					{ at: death + 1e-3, gain: 0.5 },
					{ at: death + FADE_MUSIC, gain: 0 },
				];
			},
			get hitsUntil() {
				return model.death() ?? undefined;
			},
			get end() {
				const death = model.death();
				return death === null ? undefined : death + SCENE_DELAY;
			},
		};
	}
}

export const retribution: ModFactory = (data, env) =>
	new Retribution(data, env, 1);

export const retributionSecond: ModFactory = (data, env) =>
	new Retribution(data, env, 2);
