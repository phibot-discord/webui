import { num, pidOf } from "../../data";
import type { FxContext, FxMod, ModData, ModFactory, Rgba } from "../../engine";
import type { Clip, Curve } from "../../track";
import { type Box, canvasBox, colorOf, get, layout, Painter } from "./ui";

const TRIGGER_TIME = 76.95;
const MUSIC_DELAY = 1.5;
const EMPTY_STATE_LENGTH = 1;
const CHANNELS = ["m_Color.r", "m_Color.g", "m_Color.b", "m_Color.a"];

export type Transition = {
	exit: number | null;
	duration: number;
};

type Layer = {
	go: string;
	clip: Clip | null;
	channels: (Curve | null)[];
	base: Rgba;
	baseSprite: string | null;
	enter: Transition;
	box: Box;
};

function first(v: unknown): unknown {
	return Array.isArray(v) ? v[0] : undefined;
}

function transitionOf(data: ModData, controller: string | null): Transition {
	const c = get(data.obj(controller)?.data, "m_Controller");
	const machine = get(first(get(c, "m_StateMachineArray")), "data");
	const states = get(machine, "m_StateConstantArray");
	const index = num(get(machine, "m_DefaultState"), 0);
	const state = get(Array.isArray(states) ? states[index] : undefined, "data");
	const tr = get(first(get(state, "m_TransitionConstantArray")), "data");
	const has = !!num(get(tr, "m_HasExitTime"), 1);
	const fixed = !!num(get(tr, "m_HasFixedDuration"), 1);
	const raw = num(get(tr, "m_TransitionDuration"), 0.25);
	return {
		exit: has ? num(get(tr, "m_ExitTime"), 0.75) : null,
		duration: Math.max(0, fixed ? raw : raw * EMPTY_STATE_LENGTH),
	};
}

export function qzkStart(enter: Transition, offset: number): number {
	if (enter.exit === null) return TRIGGER_TIME;
	const len = EMPTY_STATE_LENGTH;
	const exit = enter.exit - Math.floor(enter.exit / len) * len;
	const clock = TRIGGER_TIME + MUSIC_DELAY + offset;
	const phase = clock - Math.floor(clock / len) * len;
	let wait = exit - phase;
	if (wait <= 1e-9) wait += len;
	return TRIGGER_TIME + wait;
}

export const qzk: ModFactory = (data): FxMod => {
	const mb = data.script("QzkLevelEffect")?.[1].data;
	const byGo = new Map<string, string>();
	for (const key of ["blackBgAnimator", "animator", "whiteFadeAnimator"]) {
		const a = pidOf(get(mb, key));
		const go = data.gameObject(a);
		if (a && go) byGo.set(go, a);
	}
	const canvasGo = data.gameObject(pidOf(get(mb, "canvas"))) ?? data.root;
	const layers: Layer[] = [];
	for (const go of data.children(canvasGo)) {
		const image = data.component(go, "Image")?.[1].data;
		if (!image) continue;
		const animator = byGo.get(go) ?? null;
		const controller = pidOf(get(data.obj(animator)?.data, "m_Controller"));
		const clip = data.clip(
			pidOf(first(get(data.obj(controller)?.data, "m_AnimationClips"))),
		);
		layers.push({
			go,
			clip,
			channels: CHANNELS.map((a) => clip?.track("", a) ?? null),
			base: colorOf(image.m_Color, [1, 1, 1, 1]),
			baseSprite: pidOf(image.m_Sprite),
			enter: transitionOf(data, controller),
			box: { x: 0, y: 0, w: 0, h: 0 },
		});
	}
	const paint = new Painter();
	const color: Rgba = [1, 1, 1, 0];
	let unit = 0;
	let offset = 0;
	return {
		setup(ctx: FxContext) {
			const canvas = canvasBox(
				data,
				canvasGo,
				ctx.world.halfW / ctx.world.halfH,
			);
			unit = (2 * ctx.world.halfH) / Math.max(1e-6, canvas.h);
			for (const l of layers)
				l.box = layout(data, data.transform(l.go), canvas);
		},
		frame(t: number, _out, ctx: FxContext) {
			offset = Math.round((ctx.time - t) * 1e4) / 1e4;
		},
		top(ctx: FxContext, t: number) {
			for (const l of layers) {
				const t0 = qzkStart(l.enter, offset);
				if (!(t >= t0) || !l.clip) continue;
				const u = t - t0;
				const d = l.enter.duration;
				const w = d > 0 ? Math.min(u / d, 1) : 1;
				const ct = l.clip.time(u);
				for (let i = 0; i < 4; i++) {
					const c = l.channels[i];
					const b = l.base[i] ?? 1;
					color[i] = c ? b + (c.evaluate(ct) - b) * w : b;
				}
				if (!(color[3] > 1e-4)) continue;
				const pid = l.clip.ref("", "m_Sprite", u) ?? l.baseSprite;
				paint.box(ctx, l.box, unit, color, pid ? ctx.sprite(pid) : null);
			}
		},
	};
};
