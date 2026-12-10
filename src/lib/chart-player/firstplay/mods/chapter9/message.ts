import { type ModData, num, pidOf } from "../../data";
import type { FxContext, ModFactory } from "../../engine";
import type { Director } from "../../track";
import {
	activate,
	behaviour,
	bindTexture,
	color8,
	DIMMED,
	effect,
	field,
	type Material,
	makeSampler,
	material,
	push,
	steps,
	Tracks,
	unbind,
	uniforms,
	wrap2,
} from "./common";

const KALEIDO_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_normal;
uniform sampler2D u_trans;
uniform vec4 u_nST;
uniform vec4 u_tST;
uniform vec2 u_nMove;
uniform vec2 u_tMove;
uniform float u_nStrength;
uniform float u_contrast;
uniform float u_hue;
uniform float u_sat;
uniform float u_mix;
uniform float u_inner;
uniform float u_outer;
uniform float u_alpha;
out vec4 o;
const vec3 LUM = vec3(0.2125, 0.7154, 0.0721);
float smooth01(float x) {
	x = clamp(x, 0.0, 1.0);
	return x * x * (3.0 - 2.0 * x);
}
vec3 toHsv(vec3 c) {
	float hi = max(c.r, max(c.g, c.b));
	float lo = min(c.r, min(c.g, c.b));
	float d = hi - lo;
	float h = 0.0;
	if (d > 0.0) {
		if (hi == c.r) {
			h = (c.g - c.b) / d;
		} else if (hi == c.g) {
			h = 2.0 + (c.b - c.r) / d;
		} else {
			h = 4.0 + (c.r - c.g) / d;
		}
		h = fract(h / 6.0);
	}
	return vec3(h, d / (hi + 1e-10), hi);
}
vec3 fromHsv(vec3 c) {
	vec3 k = clamp(abs(fract(c.x + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
	return c.z * mix(vec3(1.0), k, c.y);
}
void main() {
	vec2 c = v_uv - 0.5;
	vec2 polar = vec2(length(c), atan(c.y, c.x));
	vec2 nUV = polar * u_nST.xy + u_nST.zw + u_nMove;
	vec2 n = texture(u_normal, nUV).xy * 2.0 - 1.0;
	vec2 tUV = polar * u_tST.xy + u_tST.zw + u_tMove + n * u_nStrength;
	float r = polar.x + n.x * u_nStrength;
	vec3 col = (texture(u_trans, tUV).rgb - 0.5) * u_contrast + 0.5;
	vec3 hsv = toHsv(col);
	col = fromHsv(vec3(fract(hsv.x + u_hue), hsv.y, hsv.z));
	float l = dot(col, LUM);
	col = (l + u_sat * (col - l)) * u_mix;
	float m = smooth01((abs(r) - u_inner) / (u_outer - u_inner));
	o = vec4(clamp(col * m * u_alpha, 0.0, 1.0), 0.0);
}`;

const KALEIDO_UNIFORMS = [
	"u_normal",
	"u_trans",
	"u_nST",
	"u_tST",
	"u_nMove",
	"u_tMove",
	"u_nStrength",
	"u_contrast",
	"u_hue",
	"u_sat",
	"u_mix",
	"u_inner",
	"u_outer",
	"u_alpha",
] as const;

const PARTICLE_VS = `#version 300 es
layout(location = 0) in vec2 a_corner;
uniform float u_age;
uniform float u_rate;
uniform float u_life;
uniform uint u_seed;
uniform vec2 u_origin;
uniform vec2 u_box;
uniform float u_vel;
uniform float u_force;
uniform vec2 u_speed;
uniform float u_size;
uniform vec4 u_curve;
uniform vec2 u_world;
out vec2 v_uv;
out float v_sy;
uint mixBits(uint v) {
	v ^= v >> 16u;
	v *= 0x7feb352du;
	v ^= v >> 15u;
	v *= 0x846ca68bu;
	v ^= v >> 16u;
	return v;
}
float rand(uint k, uint salt) {
	return float(mixBits(k * 3u + salt + u_seed) >> 8u) / 16777216.0;
}
void main() {
	float k = floor(u_age * u_rate) - float(gl_InstanceID);
	float age = u_age - k / u_rate;
	v_uv = a_corner * 0.5 + 0.5;
	v_sy = 0.0;
	if (k < 0.0 || age >= u_life) {
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
		return;
	}
	uint id = uint(k);
	float x = u_origin.x + (rand(id, 0u) * 2.0 - 1.0) * u_box.x;
	float y0 = u_origin.y + (rand(id, 1u) * 2.0 - 1.0) * u_box.y;
	float m = mix(u_speed.x, u_speed.y, rand(id, 2u));
	float y = y0 + m * (u_vel * age + 0.5 * u_force * age * age);
	float p = clamp(age / u_life, 0.0, 1.0);
	float p2 = p * p;
	float p3 = p2 * p;
	float curve = (2.0 * p3 - 3.0 * p2 + 1.0) * u_curve.x + (p3 - 2.0 * p2 + p) * u_curve.z + (p3 - p2) * u_curve.w + (3.0 * p2 - 2.0 * p3) * u_curve.y;
	vec2 pos = vec2(x, y) + a_corner * 0.5 * u_size * curve;
	gl_Position = vec4(pos / u_world, 0.0, 1.0);
	v_sy = pos.y / u_world.y * 0.5 + 0.5;
}`;

const PARTICLE_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
in float v_sy;
uniform sampler2D u_tex;
uniform float u_hide;
uniform float u_soft;
uniform float u_bloom;
uniform float u_above;
out vec4 o;
float smooth01(float x) {
	x = clamp(x, 0.0, 1.0);
	return x * x * (3.0 - 2.0 * x);
}
void main() {
	float s = max(u_soft, 1e-4);
	float h = u_above > 0.5
		? 1.0 - smooth01((v_sy - (1.0 - u_hide - s)) / s)
		: smooth01((v_sy - u_hide) / s);
	vec2 c = texture(u_tex, v_uv).rg;
	float a = clamp(h * max(c.g, c.r * u_bloom), 0.0, 1.0);
	o = vec4(a, a, a, a);
}`;

const PARTICLE_UNIFORMS = [
	"u_age",
	"u_rate",
	"u_life",
	"u_seed",
	"u_origin",
	"u_box",
	"u_vel",
	"u_force",
	"u_speed",
	"u_size",
	"u_curve",
	"u_world",
	"u_tex",
	"u_hide",
	"u_soft",
	"u_bloom",
	"u_above",
] as const;

type Emitter = {
	origin: [number, number];
	box: [number, number];
	rate: number;
	life: number;
	vel: number;
	force: number;
	speed: [number, number];
	size: number;
	curve: [number, number, number, number];
	tex: string | null;
	bloom: number;
	soft: number;
	above: boolean;
	seed: number;
};

function minMax(v: unknown, fallback: number): [number, number] {
	const state = num(field(v, "minMaxState"));
	const hi = num(field(v, "scalar"), fallback);
	if (state === 3) return [num(field(v, "minScalar"), hi), hi];
	return [hi, hi];
}

function sizeCurve(v: unknown): [number, number, number, number] {
	const k = num(field(v, "scalar"), 1);
	const keys = field(field(v, "maxCurve"), "m_Curve");
	if (
		num(field(v, "minMaxState")) !== 1 ||
		!Array.isArray(keys) ||
		keys.length < 2
	) {
		return [k, k, 0, 0];
	}
	const a = keys[0];
	const b = keys[keys.length - 1];
	return [
		num(field(a, "value")) * k,
		num(field(b, "value")) * k,
		num(field(a, "outSlope")) * k,
		num(field(b, "inSlope")) * k,
	];
}

function emitter(
	data: ModData,
	ref: unknown,
	mat: Material,
	seed: number,
): Emitter | null {
	const ps = data.ref(ref);
	if (!ps) return null;
	const rate = minMax(field(ps.data.EmissionModule, "rateOverTime"), 10)[1];
	const life = minMax(field(ps.data.InitialModule, "startLifetime"), 5)[1];
	if (!(rate > 0) || !(life > 0)) return null;
	const d = ps.data;
	const tr = data.obj(data.transform(data.gameObject(pidOf(ref))));
	const pos = tr?.data.m_LocalPosition;
	const shape = d.ShapeModule;
	const scale = field(shape, "m_Scale");
	const init = d.InitialModule;
	const velocity = d.VelocityModule;
	const force = d.ForceModule;
	const main = mat.textures.get("_MainTex");
	const size = minMax(field(init, "startSize"), 1)[1];
	return {
		origin: [num(field(pos, "x")), num(field(pos, "y"))],
		box: [num(field(scale, "x"), 1) / 2, num(field(scale, "y"), 1) / 2],
		rate,
		life,
		vel: field(velocity, "enabled") ? minMax(field(velocity, "y"), 0)[1] : 0,
		force: field(force, "enabled") ? minMax(field(force, "y"), 0)[1] : 0,
		speed: field(velocity, "enabled")
			? minMax(field(velocity, "speedModifier"), 1)
			: [1, 1],
		size,
		curve: field(d.SizeModule, "enabled")
			? sizeCurve(field(d.SizeModule, "curve"))
			: [1, 1, 0, 0],
		tex: main?.pid ?? null,
		bloom: mat.floats.get("_BloomBrightness") ?? 1,
		soft: mat.floats.get("_HideSmoothness") ?? 0,
		above: (mat.floats.get("_HideAbove") ?? 0) > 0.5,
		seed,
	};
}

export const message: ModFactory = (data) => {
	const mb = behaviour(data, "MessageLevelEffects");
	const d = new Tracks(data, mb);
	const vignette = effect(data, mb.vignettePlus);
	const lens = effect(data, mb.lensDistortion);
	const glitch = effect(data, mb.glitch);
	const bloom = effect(data, mb.bloom);
	const balance = effect(data, mb.colorBalance);
	const band = effect(data, mb.lightBand);
	const chain = steps([glitch, balance, band, bloom, vignette, lens]);
	const kaleido = material(data, mb.kaleidoMat);
	const normal = kaleido.textures.get("_Normal");
	const trans = kaleido.textures.get("_TransMap");
	const kf = (k: string, v: number) => kaleido.floats.get(k) ?? v;
	const kc = (k: string) => kaleido.colors.get(k) ?? [0, 0, 0, 0];
	const nMove = kc("_NormalMoveDir");
	const tMove = kc("_TransMoveDir");
	const inner = Math.max(
		kf("_CenterMaskRadius", 0) - kf("_CenterMaskSmoothness", 0),
		0,
	);
	const outer = Math.max(inner + 1e-5, kf("_CenterMaskRadius", 0));
	const emitters = [
		emitter(
			data,
			mb.topParticleSystem,
			material(data, mb.particleTopMaterial),
			0x2c9a11,
		),
		emitter(
			data,
			mb.bottomParticleSystem,
			material(data, mb.particleBottomMaterial),
			0x7e3b05,
		),
	].filter((e): e is Emitter => e !== null);
	const particleStart = num(mb.particleStartTime, 999);
	const tracks: Record<string, Director> = {};
	for (const k of [
		"vignetteSmoothness",
		"vignetteRadius",
		"vignetteDarkness",
		"vignetteNoiseBrightness",
		"vignetteNoiseSaturation",
		"vignetteLineOpacity",
		"glitchRange",
		"conv",
		"edgeSmoothness",
		"bloomBrightness",
		"exposure",
		"contrast",
		"saturation",
		"bandWidth",
		"bandSmoothness",
		"particleHideOffset",
		"bgAlpha",
		"kaleidoMix",
	]) {
		tracks[k] = d.get(k);
	}
	const E = (k: string, t: number) => tracks[k]?.evaluate(t) ?? 0;
	let kProg: WebGLProgram | null = null;
	let kLoc: Record<
		(typeof KALEIDO_UNIFORMS)[number],
		WebGLUniformLocation | null
	> | null = null;
	let pProg: WebGLProgram | null = null;
	let pLoc: Record<
		(typeof PARTICLE_UNIFORMS)[number],
		WebGLUniformLocation | null
	> | null = null;
	let mirror: WebGLSampler | null = null;
	let clampS: WebGLSampler | null = null;
	let vao: WebGLVertexArrayObject | null = null;
	let buf: WebGLBuffer | null = null;
	let alpha = 0;
	let mixK = 0;
	let hide = 1;
	let age = -1;
	return {
		needs() {
			const out: string[] = [];
			const add = (pid: string | null | undefined) => {
				if (pid && !out.includes(pid)) out.push(pid);
			};
			add(pidOf(glitch?.s.glitchTex));
			add(normal?.pid);
			add(trans?.pid);
			for (const e of emitters) add(e.tex);
			return out;
		},
		setup(ctx) {
			const gl = ctx.gl;
			kProg = ctx.program("chapter9:kaleido", KALEIDO_FS);
			kLoc = uniforms(gl, kProg, KALEIDO_UNIFORMS);
			pProg = ctx.program("chapter9:particle", PARTICLE_FS, PARTICLE_VS);
			pLoc = uniforms(gl, pProg, PARTICLE_UNIFORMS);
			mirror = makeSampler(gl, gl.MIRRORED_REPEAT);
			clampS = makeSampler(gl, gl.CLAMP_TO_EDGE);
			vao = gl.createVertexArray();
			buf = gl.createBuffer();
			if (vao && buf) {
				gl.bindVertexArray(vao);
				gl.bindBuffer(gl.ARRAY_BUFFER, buf);
				gl.bufferData(
					gl.ARRAY_BUFFER,
					new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
					gl.STATIC_DRAW,
				);
				gl.enableVertexAttribArray(0);
				gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
				gl.bindVertexArray(null);
				gl.bindBuffer(gl.ARRAY_BUFFER, null);
			}
		},
		frame(t, out) {
			if (vignette) {
				const s = vignette.s;
				s.smoothness = E("vignetteSmoothness", t);
				s.radius = E("vignetteRadius", t);
				s.darkness = E("vignetteDarkness", t);
				s.noiseBrightness = E("vignetteNoiseBrightness", t);
				s.noiseSaturation = E("vignetteNoiseSaturation", t);
				s.lineOpacity = E("vignetteLineOpacity", t);
			}
			if (glitch) glitch.s.glitchRange = E("glitchRange", t);
			if (lens) {
				lens.s.convergence = E("conv", t);
				lens.s.edgeSmoothness = E("edgeSmoothness", t);
			}
			if (bloom) bloom.s.brightness = E("bloomBrightness", t);
			if (balance) {
				balance.s.brightness = E("exposure", t);
				balance.s.contrast = E("contrast", t);
				balance.s.saturation = E("saturation", t);
			}
			const bw = E("bandWidth", t);
			if (band) {
				band.s.bandWidth = bw;
				band.s.bandSmoothness = E("bandSmoothness", t);
			}
			hide = (bw + E("particleHideOffset", t)) * 0.5 + 0.5;
			alpha = color8(E("bgAlpha", t));
			mixK = E("kaleidoMix", t);
			age = t >= particleStart ? t - particleStart : -1;
			push(out, chain);
			out.caption = 0;
			out.backdrop *= DIMMED * (1 - alpha);
		},
		under(ctx: FxContext) {
			const gl = ctx.gl;
			if (kProg && kLoc && alpha > 0 && mixK > 0 && normal?.pid && trans?.pid) {
				const nt = ctx.texture(normal.pid);
				const tt = ctx.texture(trans.pid);
				if (nt && tt) {
					const time = ctx.time;
					const ns = kf("_NormalMoveSpeed", 1);
					const ts = kf("_TransMoveSpeed", 1);
					activate(gl, kProg);
					gl.uniform1i(kLoc.u_normal, 0);
					gl.uniform1i(kLoc.u_trans, 1);
					gl.uniform4f(
						kLoc.u_nST,
						normal.st[0],
						normal.st[1],
						normal.st[2],
						normal.st[3],
					);
					gl.uniform4f(
						kLoc.u_tST,
						trans.st[0],
						trans.st[1],
						trans.st[2],
						trans.st[3],
					);
					gl.uniform2f(
						kLoc.u_nMove,
						wrap2(nMove[0] * time * ns),
						wrap2(nMove[1] * time * ns),
					);
					gl.uniform2f(
						kLoc.u_tMove,
						wrap2(tMove[0] * time * ts),
						wrap2(tMove[1] * time * ts),
					);
					gl.uniform1f(kLoc.u_nStrength, kf("_NormalStrength", 1));
					gl.uniform1f(kLoc.u_contrast, kf("_ColorContrast", 1));
					gl.uniform1f(kLoc.u_hue, kf("_ColorHueShift", 0));
					gl.uniform1f(kLoc.u_sat, kf("_ColorSaturation", 1));
					gl.uniform1f(kLoc.u_mix, mixK);
					gl.uniform1f(kLoc.u_inner, inner);
					gl.uniform1f(kLoc.u_outer, outer);
					gl.uniform1f(kLoc.u_alpha, alpha);
					bindTexture(ctx, 0, nt, mirror);
					bindTexture(ctx, 1, tt, mirror);
					ctx.blend("add");
					ctx.quad();
					ctx.blend("premul");
					unbind(ctx, 2);
				}
			}
			if (!pProg || !pLoc || !vao || age < 0 || hide >= 1) return;
			activate(gl, pProg);
			gl.uniform1i(pLoc.u_tex, 0);
			gl.uniform2f(pLoc.u_world, ctx.world.halfW, ctx.world.halfH);
			gl.uniform1f(pLoc.u_hide, hide);
			gl.bindVertexArray(vao);
			ctx.blend("premul");
			for (const e of emitters) {
				const tex = e.tex ? ctx.texture(e.tex) : null;
				if (!tex) continue;
				gl.uniform1f(pLoc.u_age, age);
				gl.uniform1f(pLoc.u_rate, e.rate);
				gl.uniform1f(pLoc.u_life, e.life);
				gl.uniform1ui(pLoc.u_seed, e.seed);
				gl.uniform2f(pLoc.u_origin, e.origin[0], e.origin[1]);
				gl.uniform2f(pLoc.u_box, e.box[0], e.box[1]);
				gl.uniform1f(pLoc.u_vel, e.vel);
				gl.uniform1f(pLoc.u_force, e.force);
				gl.uniform2f(pLoc.u_speed, e.speed[0], e.speed[1]);
				gl.uniform1f(pLoc.u_size, e.size);
				gl.uniform4f(
					pLoc.u_curve,
					e.curve[0],
					e.curve[1],
					e.curve[2],
					e.curve[3],
				);
				gl.uniform1f(pLoc.u_soft, e.soft);
				gl.uniform1f(pLoc.u_bloom, e.bloom);
				gl.uniform1f(pLoc.u_above, e.above ? 1 : 0);
				bindTexture(ctx, 0, tex, clampS);
				gl.drawArraysInstanced(
					gl.TRIANGLE_STRIP,
					0,
					4,
					Math.ceil(e.life * e.rate) + 1,
				);
			}
			gl.bindVertexArray(null);
			unbind(ctx, 1);
		},
		dispose(ctx) {
			const gl = ctx.gl;
			if (mirror) gl.deleteSampler(mirror);
			if (clampS) gl.deleteSampler(clampS);
			if (vao) gl.deleteVertexArray(vao);
			if (buf) gl.deleteBuffer(buf);
			mirror = null;
			clampS = null;
			vao = null;
			buf = null;
			kProg = null;
			pProg = null;
		},
	};
};
