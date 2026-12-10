import { FX_LIFE } from "../../chart";
import { pidOf } from "../data";
import type {
	FxContext,
	FxMod,
	FxTexture,
	ModData,
	ModFactory,
	NoteSkin,
	RectOptions,
	Rgba,
	SkinBox,
	SkinHit,
	SkinNotes,
	SkinPair,
	SkinSprite,
} from "../engine";
import { num } from "../track";
import type { ModObject } from "../types";

const CLOCK_SONG = "ClockParadox.WyvernP.0";
const EVENT_TIMES = [
	108.0, 109.71428680419922, 111.42857360839844, 142.2857208251953,
];
const FINAL_SPEED = 0.2;
const ALPHA = "m_Color.a";
const RENDERER = "SpriteRenderer";
const JUDGE_SCALE = 1.35;
const BODY_X = 0.22;
const BODY_UNITS = 19;

type Vec = { x: number; y: number };

function field(o: unknown, key: string): unknown {
	return o && typeof o === "object"
		? (o as Record<string, unknown>)[key]
		: undefined;
}

function vec(v: unknown, fallback: number): Vec {
	return { x: num(field(v, "x"), fallback), y: num(field(v, "y"), fallback) };
}

function rgba(v: unknown): Rgba {
	return [
		num(field(v, "r"), 1),
		num(field(v, "g"), 1),
		num(field(v, "b"), 1),
		num(field(v, "a"), 1),
	];
}

function localScale(data: ModData, go: string | null): Vec {
	return vec(data.obj(data.transform(go))?.data.m_LocalScale, 1);
}

function localPos(data: ModData, go: string | null): Vec {
	return vec(data.obj(data.transform(go))?.data.m_LocalPosition, 0);
}

type SpriteInfo = {
	rect: Vec;
	pivot: Vec;
	ppu: number;
	tr: { x: number; y: number; w: number; h: number };
	offset: Vec;
};

function spriteInfo(data: ModData, pid: string | null): SpriteInfo | null {
	const o = data.obj(pid);
	if (o?.type !== "Sprite") return null;
	const d = o.data;
	const rect = d.m_Rect;
	const tr = field(d.m_RD, "textureRect");
	const w = num(field(rect, "width"));
	const h = num(field(rect, "height"));
	if (!(w > 0 && h > 0)) return null;
	return {
		rect: { x: w, y: h },
		pivot: vec(d.m_Pivot, 0.5),
		ppu: num(d.m_PixelsToUnits, 100) || 100,
		tr: {
			x: num(field(tr, "x")),
			y: num(field(tr, "y")),
			w: num(field(tr, "width"), w),
			h: num(field(tr, "height"), h),
		},
		offset: vec(field(d.m_RD, "textureRectOffset"), 0),
	};
}

function spriteBox(info: SpriteInfo, sx: number, sy: number): SkinBox {
	const x0 = (info.offset.x - info.pivot.x * info.rect.x) / info.ppu;
	const y0 = (info.offset.y - info.pivot.y * info.rect.y) / info.ppu;
	return [
		x0 * sx,
		y0 * sy,
		(x0 + info.tr.w / info.ppu) * sx,
		(y0 + info.tr.h / info.ppu) * sy,
	];
}

function skinSprite(
	ctx: FxContext,
	data: ModData,
	pid: string,
	sx: number,
	sy: number,
): SkinSprite | null {
	const info = spriteInfo(data, pid);
	const tex = ctx.texture(pid);
	if (!info || !tex) return null;
	return {
		tex,
		uv: [
			info.tr.x / tex.w,
			info.tr.y / tex.h,
			(info.tr.x + info.tr.w) / tex.w,
			(info.tr.y + info.tr.h) / tex.h,
		],
		box: spriteBox(info, sx, sy),
	};
}

function mipmaps(gl: WebGL2RenderingContext, tex: FxTexture) {
	const target = tex.array ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
	gl.bindTexture(target, tex.tex);
	gl.generateMipmap(target);
	gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
	gl.bindTexture(target, null);
}

function controllerClip(data: ModData, animator: ModObject | null) {
	const ctrl = data.ref(animator?.data.m_Controller);
	const clips = ctrl?.data.m_AnimationClips;
	return data.clip(Array.isArray(clips) ? pidOf(clips[0]) : null);
}

type Ring = {
	path: string;
	sprite: string;
	color: Rgba;
	pos: Vec;
	scale: Vec;
};

function clockTime(t: number): number {
	for (let i = EVENT_TIMES.length - 1; i >= 0; i--) {
		const at = EVENT_TIMES[i]!;
		if (t >= at) {
			return (t - at) * (i === EVENT_TIMES.length - 1 ? FINAL_SPEED : 1);
		}
	}
	return -1;
}

const idle: FxMod = { frame() {}, needs: () => [] };

const clock: ModFactory = (data, env) => {
	if (env.play.song !== CLOCK_SONG) return idle;
	const mission = data.script("RrharilMissionStart")?.[1] ?? null;
	const animator = data.ref(mission?.data.clockAnimator);
	const root = data.gameObject(pidOf(mission?.data.clockAnimator));
	const clip = controllerClip(data, animator);
	const top = localScale(data, root);
	const rings: Ring[] = [];
	for (const go of data.children(root)) {
		const sr = data.component(go, RENDERER)?.[1];
		const sprite = pidOf(sr?.data.m_Sprite);
		if (!sr || !sprite) continue;
		const pos = localPos(data, go);
		const scale = localScale(data, go);
		rings.push({
			path: data.path(go, root ?? undefined),
			sprite,
			color: rgba(sr.data.m_Color),
			pos: { x: pos.x * top.x, y: pos.y * top.y },
			scale: { x: scale.x * top.x, y: scale.y * top.y },
		});
	}
	const drawn: { ring: Ring; sprite: SkinSprite }[] = [];
	const color: Rgba = [1, 1, 1, 1];
	const rect: RectOptions = {
		x: 0,
		y: 0,
		w: 1,
		h: 1,
		color,
		pivot: [0.5, 0.5],
	};
	return {
		needs: () => rings.map((r) => r.sprite),
		setup(ctx) {
			drawn.length = 0;
			for (const ring of rings) {
				const sprite = skinSprite(
					ctx,
					data,
					ring.sprite,
					ring.scale.x,
					ring.scale.y,
				);
				if (!sprite) continue;
				mipmaps(ctx.gl, sprite.tex);
				drawn.push({ ring, sprite });
			}
		},
		frame() {},
		under(ctx, t) {
			const ct = clockTime(t);
			for (const { ring, sprite } of drawn) {
				const a =
					ct < 0 || !clip
						? ring.color[3]
						: clip.value(ring.path, ALPHA, ct, ring.color[3], RENDERER);
				if (!(a > 0)) continue;
				const b = sprite.box;
				color[0] = ring.color[0];
				color[1] = ring.color[1];
				color[2] = ring.color[2];
				color[3] = Math.min(a, 1);
				rect.x = ring.pos.x + (b[0] + b[2]) / 2;
				rect.y = ring.pos.y + (b[1] + b[3]) / 2;
				rect.w = b[2] - b[0];
				rect.h = b[3] - b[1];
				rect.tex = sprite.tex;
				rect.uv = sprite.uv;
				ctx.rect(rect);
			}
		},
	};
};

type NotePlan = {
	tap: [string, string];
	drag: [string, string];
	flick: [string, string];
	head: [string, string];
	body: [string, string];
	scale: { tap: Vec; drag: Vec; flick: Vec; head: Vec; body: Vec };
	stretch: number;
};

type HitPlan = {
	frames: string[];
	fps: number;
	color: Rgba;
	canvas: SpriteInfo;
};

type UiPlan = { unit: number; notes: NotePlan | null; hit: HitPlan | null };

function pair(a: string | null, b: string | null): [string, string] | null {
	return a ? [a, b ?? a] : null;
}

function noteImage(data: ModData, go: string | null, script: string) {
	return pidOf(data.component(go, script)?.[1].data.noteImage);
}

function readNotes(
	data: ModData,
	ui: Record<string, unknown>,
): NotePlan | null {
	const click = pidOf(ui.Click);
	const drag = pidOf(ui.Drag);
	const flick = pidOf(ui.Flick);
	const hold = pidOf(ui.Hold);
	const holdCtl = data.component(hold, "HoldControl")?.[1].data;
	const images = Array.isArray(holdCtl?.noteImages) ? holdCtl.noteImages : [];
	const headGo = pidOf(holdCtl?.holdHead);
	const tap = pair(noteImage(data, click, "ClickControl"), pidOf(ui.ClickHL));
	const dragP = pair(noteImage(data, drag, "DragControl"), pidOf(ui.DragHL));
	const flickP = pair(
		noteImage(data, flick, "FlickControl"),
		pidOf(ui.FlickHL),
	);
	const head = pair(pidOf(images[0]), pidOf(ui.HoldHL0));
	const body = pair(pidOf(images[1]), pidOf(ui.HoldHL1));
	const bodyInfo = spriteInfo(data, body?.[0] ?? null);
	if (!tap || !dragP || !flickP || !head || !body || !bodyInfo) return null;
	const holdScale = localScale(data, hold);
	const headScale = localScale(data, headGo);
	const k = num(holdCtl?.scale, 1);
	return {
		tap,
		drag: dragP,
		flick: flickP,
		head,
		body,
		scale: {
			tap: localScale(data, click),
			drag: localScale(data, drag),
			flick: localScale(data, flick),
			head: { x: holdScale.x * headScale.x, y: holdScale.y * headScale.y },
			body: { x: k * BODY_X, y: 1 },
		},
		stretch: bodyInfo.rect.y / bodyInfo.ppu / BODY_UNITS,
	};
}

function readHit(data: ModData, judge: string | null): HitPlan | null {
	const sr = data.component(judge, RENDERER)?.[1];
	const clip = controllerClip(
		data,
		data.component(judge, "Animator")?.[1] ?? null,
	);
	const life = num(
		data.component(judge, "DestroyThis")?.[1].data.TimeLenth,
		Number.POSITIVE_INFINITY,
	);
	const track = clip?.refs.find((r) => r.attribute === "m_Sprite");
	if (!sr || !clip || !track?.pids.length) return null;
	const fps = clip.frameRate > 0 ? clip.frameRate : 60;
	const span = Math.min(life, FX_LIFE);
	const count = Math.max(1, Math.ceil(span * fps - 1e-6));
	const frames: string[] = [];
	let k = 0;
	for (let f = 0; f < count; f++) {
		while (k + 1 < track.t.length && track.t[k + 1]! <= f / fps + 1e-6) k++;
		const pid = track.pids[k] ?? null;
		if (!pid) return null;
		frames.push(pid);
	}
	const canvas = spriteInfo(data, frames[0] ?? null);
	if (!canvas) return null;
	return { frames, fps, color: rgba(sr.data.m_Color), canvas };
}

function readUi(data: ModData, withNotes: boolean): UiPlan | null {
	const ui = data.script("UiChange")?.[1].data;
	if (!ui) return null;
	const click = pidOf(ui.Click);
	const tap = spriteInfo(data, noteImage(data, click, "ClickControl"));
	const unit = tap ? (tap.rect.x / tap.ppu) * localScale(data, click).x : 0;
	if (!(unit > 0)) return null;
	return {
		unit,
		notes: withNotes ? readNotes(data, ui) : null,
		hit: readHit(data, pidOf(ui.perfectJudge)),
	};
}

const COPY_VS = `#version 300 es
layout(location = 0) in vec2 a_corner;
uniform vec4 u_dst;
uniform vec4 u_src;
out vec2 v_uv;
void main() {
	vec2 k = a_corner * 0.5 + 0.5;
	v_uv = mix(u_src.xy, u_src.zw, k);
	gl_Position = vec4(mix(u_dst.xy, u_dst.zw, k), 0.0, 1.0);
}`;

const COPY_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
out vec4 o;
void main() {
	o = texture(u_tex, v_uv);
}`;

function frameArray(
	ctx: FxContext,
	data: ModData,
	plan: HitPlan,
): FxTexture | null {
	const gl = ctx.gl;
	const w = Math.round(plan.canvas.rect.x);
	const h = Math.round(plan.canvas.rect.y);
	const layers = plan.frames.length;
	const tex = gl.createTexture();
	const fb = gl.createFramebuffer();
	if (!tex || !fb) return null;
	const levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
	gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
	gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, w, h, layers);
	gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texParameteri(
		gl.TEXTURE_2D_ARRAY,
		gl.TEXTURE_MIN_FILTER,
		gl.LINEAR_MIPMAP_LINEAR,
	);
	gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
	const p = ctx.program("rrharil:frame", COPY_FS, COPY_VS);
	const dst = gl.getUniformLocation(p, "u_dst");
	const src = gl.getUniformLocation(p, "u_src");
	gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
	gl.viewport(0, 0, w, h);
	gl.disable(gl.BLEND);
	// biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
	gl.useProgram(p);
	gl.uniform1i(gl.getUniformLocation(p, "u_tex"), 0);
	gl.activeTexture(gl.TEXTURE0);
	plan.frames.forEach((pid, layer) => {
		gl.framebufferTextureLayer(
			gl.FRAMEBUFFER,
			gl.COLOR_ATTACHMENT0,
			tex,
			0,
			layer,
		);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		const info = spriteInfo(data, pid);
		const from = ctx.texture(pid);
		if (!info || !from) return;
		const x0 = info.offset.x - info.pivot.x * info.rect.x;
		const y0 = info.offset.y - info.pivot.y * info.rect.y;
		const cx = plan.canvas.pivot.x * w;
		const cy = plan.canvas.pivot.y * h;
		gl.uniform4f(
			dst,
			((cx + x0) / w) * 2 - 1,
			((cy + y0) / h) * 2 - 1,
			((cx + x0 + info.tr.w) / w) * 2 - 1,
			((cy + y0 + info.tr.h) / h) * 2 - 1,
		);
		gl.uniform4f(
			src,
			info.tr.x / from.w,
			info.tr.y / from.h,
			(info.tr.x + info.tr.w) / from.w,
			(info.tr.y + info.tr.h) / from.h,
		);
		gl.bindTexture(gl.TEXTURE_2D, from.tex);
		ctx.quad();
	});
	gl.bindTexture(gl.TEXTURE_2D, null);
	gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	gl.deleteFramebuffer(fb);
	gl.enable(gl.BLEND);
	ctx.blend("premul");
	ctx.bind();
	const out: FxTexture = { tex, w, h, layers, array: true };
	mipmaps(gl, out);
	return out;
}

function buildNotes(
	ctx: FxContext,
	data: ModData,
	plan: NotePlan,
): SkinNotes | null {
	const made = new Map<FxTexture, true>();
	const one = (pid: string, s: Vec): SkinSprite | null => {
		const sp = skinSprite(ctx, data, pid, s.x, s.y);
		if (sp && !made.has(sp.tex)) {
			made.set(sp.tex, true);
			mipmaps(ctx.gl, sp.tex);
		}
		return sp;
	};
	const two = (ids: [string, string], s: Vec): SkinPair | null => {
		const a = one(ids[0], s);
		const b = one(ids[1], s);
		return a && b ? [a, b] : null;
	};
	const tap = two(plan.tap, plan.scale.tap);
	const drag = two(plan.drag, plan.scale.drag);
	const flick = two(plan.flick, plan.scale.flick);
	const head = two(plan.head, plan.scale.head);
	const body = two(plan.body, plan.scale.body);
	if (!tap || !drag || !flick || !head || !body) return null;
	return { tap, drag, flick, head, body, stretch: plan.stretch };
}

function uiChange(withNotes: boolean): ModFactory {
	return (data) => {
		const plan = readUi(data, withNotes);
		if (!plan) return idle;
		let skin: NoteSkin | null = null;
		let frames: FxTexture | null = null;
		const needs = new Set<string>(plan.hit?.frames ?? []);
		if (plan.notes) {
			for (const ids of [
				plan.notes.tap,
				plan.notes.drag,
				plan.notes.flick,
				plan.notes.head,
				plan.notes.body,
			]) {
				needs.add(ids[0]);
				needs.add(ids[1]);
			}
		}
		const drop = (ctx: FxContext) => {
			if (frames) ctx.gl.deleteTexture(frames.tex);
			frames = null;
			skin = null;
		};
		return {
			needs: () => [...needs],
			setup(ctx) {
				drop(ctx);
				const notes = plan.notes ? buildNotes(ctx, data, plan.notes) : null;
				let hit: SkinHit | null = null;
				const h = plan.hit;
				if (h) {
					frames = frameArray(ctx, data, h);
					if (frames) {
						const c = h.canvas;
						const box = spriteBox(
							{
								...c,
								offset: { x: 0, y: 0 },
								tr: { x: 0, y: 0, w: c.rect.x, h: c.rect.y },
							},
							JUDGE_SCALE,
							JUDGE_SCALE,
						);
						hit = {
							tex: frames,
							frames: frames.layers,
							fps: h.fps,
							box,
							color: h.color,
						};
					}
				}
				skin = notes || hit ? { unit: plan.unit, notes, hit } : null;
			},
			frame() {},
			skin: () => skin,
			dispose: drop,
		};
	};
}

export const mods: Record<string, ModFactory> = {
	RrharilEventEnter: clock,
	"001UiChange": uiChange(true),
	"100UiChange": uiChange(false),
};
