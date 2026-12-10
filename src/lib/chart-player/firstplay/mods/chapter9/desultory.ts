import { type ModData, num, pidOf } from "../../data";
import type { FxContext, ModFactory } from "../../engine";
import type { PostStep } from "../../post";
import {
	activate,
	behaviour,
	bindTexture,
	color8,
	DIMMED,
	effect,
	type Fields,
	field,
	makeSampler,
	material,
	push,
	scalerFactor,
	steps,
	Tracks,
	unbind,
	uniforms,
} from "./common";

const GRID_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_span;
uniform vec4 u_st;
uniform float u_phase;
uniform vec3 u_gridColor;
uniform vec3 u_bloomColor;
uniform float u_gridBright;
uniform float u_bloomBright;
uniform vec4 u_tint;
out vec4 o;
float screen1(float a, float b) {
	return 1.0 - (1.0 - a) * (1.0 - b);
}
vec4 layer(vec2 uv) {
	vec2 g = texture(u_tex, uv * u_st.xy + u_st.zw).rg;
	vec3 col = g.r * u_gridColor * u_gridBright + g.g * u_bloomColor * (u_bloomBright * u_bloomBright * u_bloomBright);
	float a = clamp(screen1(g.r * u_gridBright, g.g * clamp(10.0 * u_bloomBright, 0.0, 1.0)), 0.0, 1.0);
	return vec4(col * a, a);
}
void main() {
	vec2 c = (v_uv - 0.5) * u_span;
	float z = exp2(-u_phase);
	vec4 m = mix(layer(c * z + 0.5), layer(c * 2.0 * z + 0.5), u_phase) * u_tint;
	vec3 rgb = clamp(m.rgb, 0.0, 1.0) * clamp(m.a, 0.0, 1.0);
	o = vec4(rgb, 0.0);
}`;

const GRID_UNIFORMS = [
	"u_tex",
	"u_span",
	"u_st",
	"u_phase",
	"u_gridColor",
	"u_bloomColor",
	"u_gridBright",
	"u_bloomBright",
	"u_tint",
] as const;

type SlashInfo = {
	time: number;
	x: number;
	y: number;
	line: number;
	dir: number;
};

function slashInfos(v: unknown): SlashInfo[] {
	if (!Array.isArray(v)) return [];
	return v.map((e) => {
		const pos = field(e, "pos");
		return {
			time: num(field(e, "time")),
			x: num(field(pos, "x")),
			y: num(field(pos, "y")),
			line: num(field(e, "lineDir")),
			dir: num(field(e, "slashDir")),
		};
	});
}

function lastAt(list: readonly SlashInfo[], t: number): SlashInfo | null {
	for (let i = list.length - 1; i >= 0; i--) {
		const s = list[i];
		if (s && s.time <= t) return s;
	}
	return null;
}

function slashSlots(step: PostStep | null, n: number): Fields[] {
	if (!step) return [];
	const raw = Array.isArray(step.s.Slashes)
		? (step.s.Slashes as unknown[])
		: [];
	const out: Fields[] = [];
	for (let i = 0; i < n; i++) {
		const e = raw[i];
		const slot: Fields =
			e && typeof e === "object" ? (e as Fields) : { Strength: 0 };
		const pos = slot.Position;
		slot.Position = pos && typeof pos === "object" ? pos : { x: 0, y: 0 };
		out.push(slot);
	}
	step.s.Slashes = out;
	return out;
}

type Grid = {
	tex: string | null;
	st: [number, number, number, number];
	gridColor: [number, number, number, number];
	bloomColor: [number, number, number, number];
	gridBright: number;
	bloomBright: number;
	speed: number;
	side: [number, number];
	canvas: unknown;
};

function gridSetup(data: ModData, mb: Fields): Grid {
	const image = data.ref(mb.grid);
	const mat = material(data, image?.data.m_Material);
	const main = mat.textures.get("_MainTex");
	const rt = data.obj(data.transform(data.gameObject(pidOf(mb.grid))));
	const size = rt?.data.m_SizeDelta;
	return {
		tex: main?.pid ?? null,
		st: main?.st ?? [1, 1, 0, 0],
		gridColor: mat.colors.get("_GridColor") ?? [1, 1, 1, 1],
		bloomColor: mat.colors.get("_BloomColor") ?? [1, 1, 1, 1],
		gridBright: mat.floats.get("_GridBrightness") ?? 1,
		bloomBright: mat.floats.get("_BloomBrightness") ?? 1,
		speed: mat.floats.get("_ScaleSpeed") ?? 1,
		side: [num(field(size, "x"), 2000), num(field(size, "y"), 2000)],
		canvas: mb.gridCanvas,
	};
}

const FREEZE_FLASH = 1 / 60;

export const desultory: ModFactory = (data) => {
	const mb = behaviour(data, "DesultorySignalsLevelEffects");
	const d = new Tracks(data, mb);
	const vignette = effect(data, mb.vignettePlus);
	const rgbShift = effect(data, mb.rgbShift);
	const glitch = effect(data, mb.glitch);
	const dog = effect(data, mb.glitchDog);
	const slash = effect(data, mb.dimensionSlash);
	const lens = effect(data, mb.lensDistortion);
	const bloom = effect(data, mb.bloom);
	const chain = steps([rgbShift, glitch, dog, lens, bloom, slash, vignette]);
	const grid = gridSetup(data, mb);
	const freezeTime = num(mb.freezeTime, 999);
	const radius = d.get("vignetteRadius");
	const dark = d.get("vignetteDarkness");
	const bloomBright = d.get("bloomBrightness");
	const dogScale = d.get("glitchDogScale");
	const mapBright = d.get("glitchMapBrightness");
	const mapContrast = d.get("glitchMapContrast");
	const mapOffset = d.get("glitchMapOffset");
	const conv = d.get("convergence");
	const shift = d.get("shiftRadius");
	const range = d.get("glitchRange");
	const gridOpacity = d.get("gridOpacity");
	const infos = [1, 2, 3, 4, 5].map((i) => slashInfos(mb[`slash${i}Info`]));
	const strengths = [1, 2, 3, 4, 5].map((i) => d.get(`slash${i}Strength`));
	const slots = slashSlots(slash, infos.length);
	const dogSpeeds = dog
		? {
				move: num(dog.s.noiseMoveSpeed, 2),
				evolve: num(dog.s.noiseEvolveSpeed, 2),
				displace: num(dog.s.displaceSpeed, 1),
			}
		: null;
	const offset = dog?.s.glitchMapOffset;
	const dogOffset: Fields =
		offset && typeof offset === "object" ? (offset as Fields) : { x: 0, y: 0 };
	if (dog) dog.s.glitchMapOffset = dogOffset;
	let prog: WebGLProgram | null = null;
	let loc: Record<
		(typeof GRID_UNIFORMS)[number],
		WebGLUniformLocation | null
	> | null = null;
	let repeat: WebGLSampler | null = null;
	let opacity = 0;
	let frozen = false;
	let sized = [0, 0, 1];
	return {
		needs() {
			const out: string[] = [];
			const add = (v: unknown) => {
				const pid = pidOf(v);
				if (pid && !out.includes(pid)) out.push(pid);
			};
			add(glitch?.s.glitchTex);
			add(dog?.s.AndroidWireNoiseTexArray ?? dog?.s.UniversalWireNoiseTexArray);
			add(dog?.s.glitchMap);
			add(dog?.s.displaceMap);
			if (grid.tex) add({ $: grid.tex });
			return out;
		},
		setup(ctx) {
			const gl = ctx.gl;
			prog = ctx.program("chapter9:grid", GRID_FS);
			loc = uniforms(gl, prog, GRID_UNIFORMS);
			repeat = makeSampler(gl, gl.REPEAT);
		},
		frame(t, out) {
			frozen = t >= freezeTime;
			if (vignette) {
				vignette.s.radius = radius.evaluate(t);
				vignette.s.darkness = dark.evaluate(t);
			}
			if (bloom) bloom.s.brightness = bloomBright.evaluate(t);
			if (dog && dogSpeeds) {
				const s = dog.s;
				s.scale = dogScale.evaluate(t);
				s.glitchMapBrightness = mapBright.evaluate(t);
				s.glitchMapContrast = mapContrast.evaluate(t);
				const o = mapOffset.evaluate(t);
				dogOffset.x = o;
				dogOffset.y = o;
				s.noiseMoveSpeed = frozen ? 0 : dogSpeeds.move;
				s.noiseEvolveSpeed = frozen ? 0 : dogSpeeds.evolve;
				s.displaceSpeed = frozen ? 0 : dogSpeeds.displace;
				if (frozen && t < freezeTime + FREEZE_FLASH) {
					s.glitchMapBrightness = 1.6;
					s.glitchMapContrast = 3.5;
				}
			}
			if (lens) lens.s.convergence = conv.evaluate(t);
			if (rgbShift) rgbShift.s.radius = shift.evaluate(t);
			if (glitch) glitch.s.glitchRange = range.evaluate(t);
			opacity = color8(gridOpacity.evaluate(t));
			for (let i = 0; i < slots.length; i++) {
				const slot = slots[i];
				const list = infos[i];
				const strength = strengths[i];
				if (!slot || !list || !strength) continue;
				const info = lastAt(list, t);
				const pos = slot.Position as Fields;
				pos.x = info ? info.x : 0;
				pos.y = info ? info.y : 0;
				slot.LineDirection = info ? info.line : 0;
				slot.Direction = info ? info.dir : 0;
				slot.Strength = strength.evaluate(t);
			}
			push(out, chain);
			out.caption = 0;
			out.backdrop *= DIMMED;
		},
		under(ctx: FxContext) {
			if (!prog || !loc || opacity <= 0 || !grid.tex) return;
			const tex = ctx.texture(grid.tex);
			if (!tex) return;
			const gl = ctx.gl;
			if (sized[0] !== ctx.w || sized[1] !== ctx.h) {
				sized = [ctx.w, ctx.h, scalerFactor(data, grid.canvas, ctx.w, ctx.h)];
			}
			const k = sized[2] ?? 1;
			const phase = frozen ? 0 : (((ctx.time * grid.speed) % 1) + 1) % 1;
			activate(gl, prog);
			gl.uniform1i(loc.u_tex, 0);
			gl.uniform2f(
				loc.u_span,
				ctx.w / (grid.side[0] * k),
				ctx.h / (grid.side[1] * k),
			);
			gl.uniform4f(loc.u_st, grid.st[0], grid.st[1], grid.st[2], grid.st[3]);
			gl.uniform1f(loc.u_phase, phase);
			gl.uniform3f(
				loc.u_gridColor,
				grid.gridColor[0],
				grid.gridColor[1],
				grid.gridColor[2],
			);
			gl.uniform3f(
				loc.u_bloomColor,
				grid.bloomColor[0],
				grid.bloomColor[1],
				grid.bloomColor[2],
			);
			gl.uniform1f(loc.u_gridBright, grid.gridBright);
			gl.uniform1f(loc.u_bloomBright, grid.bloomBright);
			gl.uniform4f(loc.u_tint, 1, 1, 1, opacity);
			bindTexture(ctx, 0, tex, repeat);
			ctx.blend("add");
			ctx.quad();
			ctx.blend("premul");
			unbind(ctx, 1);
		},
		dispose(ctx) {
			if (repeat) ctx.gl.deleteSampler(repeat);
			repeat = null;
			prog = null;
			loc = null;
		},
	};
};
