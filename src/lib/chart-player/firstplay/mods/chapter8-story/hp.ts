import type { ModData } from "../../data";
import type {
	FxContext,
	FxFrame,
	FxMod,
	ModEnv,
	ModFactory,
} from "../../engine";
import { Curve } from "../../track";
import type { CurveData } from "../../types";
import {
	type Color,
	clamp01,
	judgeTimes,
	judgeVersion,
	spritePid,
} from "./common";

const FPS = 60;
const DT = 1 / FPS;
const TILE = 1920;
const CANVAS_H = 1080;
const BAND_H = 2160;
const GLOW_W = 100;
const WIDE = 1.1115116;
const PRE_SPEED = 200;
const COVER_PEAK = 0.83;
const SIM_TAIL = 50;

export type HpRule = {
	coverStart: number;
	start: number;
	coverSpan: number;
	colourSpan: number;
	lock: number;
	begin: number;
	timeAffect: number;
	judge: (tau: number) => number;
	startColor: Color;
	endColor: Color;
	lockColor: Color;
	cover: CurveData | null;
};

export type HpState = {
	shown: boolean;
	hp: number;
	s: number;
	opacity: number;
	main: Float32Array;
	cover: number;
	glow: number;
	slash: number;
	caption: number;
	backdrop: number;
	locked: boolean;
};

export function hpState(): HpState {
	return {
		shown: false,
		hp: 0,
		s: 0,
		opacity: 0,
		main: new Float32Array(4),
		cover: 0,
		glow: 0,
		slash: 0,
		caption: 1,
		backdrop: 1,
		locked: false,
	};
}

type Table = {
	version: number;
	n: number;
	hp: Float64Array;
	disp: Float64Array;
	pos: Float64Array;
	speed: Float64Array;
	death: number | null;
};

export class HpModel {
	private table: Table | null = null;
	private readonly cover: Curve;

	constructor(
		private readonly env: ModEnv,
		readonly rule: HpRule,
	) {
		this.cover = new Curve(rule.cover);
	}

	private build(): Table {
		const version = judgeVersion(this.env);
		if (this.table && this.table.version === version) return this.table;
		const r = this.rule;
		const times = judgeTimes(this.env);
		const last = Number.isFinite(r.lock) ? r.lock : r.start + SIM_TAIL;
		const n = Math.max(1, Math.floor((last - r.start) * FPS + 1e-9) + 1);
		const hp = new Float64Array(n);
		const disp = new Float64Array(n);
		const pos = new Float64Array(n);
		const speed = new Float64Array(n);
		let total = 0;
		let shown = 0;
		let slash = (PRE_SPEED * r.start) % TILE;
		let death: number | null = null;
		let j = 0;
		while (times && j < times.length && (times[j] ?? 0) < r.start) j++;
		for (let k = 0; k < n; k++) {
			const now = r.start + k * DT;
			while (times && j < times.length && (times[j] ?? 0) <= now) {
				if (death === null) total += r.judge((times[j] ?? 0) - r.start);
				j++;
			}
			const tau = now - r.start;
			let h = r.begin - 0.5 * r.timeAffect * tau * tau + total;
			if (death === null && h <= 0) death = now;
			if (h > 1) {
				total -= h - 1;
				h = 1;
			}
			shown = clamp01(shown + (h - shown) * clamp01(6 * DT));
			const s = shown * shown;
			const v = 2 * (100 - Math.sqrt(600 * s));
			slash = (slash + DT * v) % TILE;
			hp[k] = h;
			disp[k] = shown;
			pos[k] = slash;
			speed[k] = v;
		}
		this.table = { version, n, hp, disp, pos, speed, death };
		return this.table;
	}

	death(): number | null {
		return this.build().death;
	}

	at(t: number, out: HpState): HpState {
		const r = this.rule;
		out.locked = false;
		if (t < r.start) {
			out.shown = false;
			out.caption = 1;
			const a =
				t > r.coverStart
					? this.cover.evaluate(clamp01((t - r.coverStart) / r.coverSpan)) *
						COVER_PEAK
					: 0;
			out.backdrop = 1 - clamp01(a);
			return out;
		}
		const tb = this.build();
		const locked = t > r.lock;
		const x = Math.max(0, (Math.min(t, r.lock) - r.start) * FPS);
		const k = Math.min(tb.n - 1, Math.floor(x));
		const k1 = Math.min(tb.n - 1, k + 1);
		const f = locked || k1 === k ? 0 : x - k;
		const hp = (tb.hp[k] ?? 0) + ((tb.hp[k1] ?? 0) - (tb.hp[k] ?? 0)) * f;
		const disp =
			(tb.disp[k] ?? 0) + ((tb.disp[k1] ?? 0) - (tb.disp[k] ?? 0)) * f;
		let slash = (tb.pos[k] ?? 0) + f * DT * (tb.speed[k1] ?? 0);
		if (!locked && x > tb.n - 1) {
			slash += (x - (tb.n - 1)) * DT * (tb.speed[tb.n - 1] ?? 0);
		}
		const s = disp * disp;
		out.shown = true;
		out.hp = hp;
		out.s = s;
		out.slash = ((slash % TILE) + TILE) % TILE;
		out.cover = clamp01(1 - 2 * s) * 0.5;
		out.glow = (s < 0.02 ? 49 * s : 1 - s) * 0.3;
		out.caption = clamp01(20 * hp - 1);
		out.backdrop = disp;
		const main = out.main;
		if (locked) {
			out.locked = true;
			out.opacity = 0.5;
			main.set(r.lockColor);
			return out;
		}
		out.opacity = 0.5 * (1 - s) * (1 - s) + 0.1;
		const c = clamp01((t - r.start) / r.colourSpan);
		for (let i = 0; i < 4; i++) {
			const a = r.startColor[i] ?? 1;
			main[i] = a + ((r.endColor[i] ?? a) - a) * c;
		}
		return out;
	}
}

const models = new WeakMap<object, HpModel>();

export function shareHp(env: ModEnv, model: HpModel) {
	models.set(env, model);
}

export function sharedHp(env: ModEnv): HpModel | null {
	return models.get(env) ?? null;
}

const BAND_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform vec2 u_canvas;
uniform vec4 u_band;
uniform vec4 u_main;
uniform vec4 u_look;
uniform vec4 u_slashUv;
uniform vec4 u_glowUv;
uniform sampler2D u_slash;
uniform sampler2D u_glowTex;
out vec4 o;
void main() {
	vec2 p = (v_uv - 0.5) * u_canvas;
	vec2 m = vec2(u_band.z * p.x - u_band.w * p.y, u_band.w * p.x + u_band.z * p.y);
	float hw = u_band.x;
	float op = u_look.x;
	vec4 c = vec4(0.0);
	if (abs(m.y) <= ${BAND_H / 2}.0) {
		float d = abs(m.x) - hw;
		if (d <= 0.0) {
			float a = u_main.a * op;
			c = vec4(u_main.rgb * a, a);
			if (abs(p.y) <= ${CANVAS_H / 2}.0) {
				float u = fract((p.x + ${TILE / 2}.0 - u_band.y) / ${TILE}.0);
				vec2 uv = mix(u_slashUv.xy, u_slashUv.zw, vec2(u, p.y / ${CANVAS_H}.0 + 0.5));
				vec4 s = texture(u_slash, uv);
				float sa = s.a * u_look.w * op;
				c = c * (1.0 - sa) + vec4(s.rgb * sa, sa);
			}
		} else if (d < ${GLOW_W}.0) {
			vec2 uv = mix(u_glowUv.xy, u_glowUv.zw, vec2(d / ${GLOW_W}.0, 0.5));
			vec4 g = texture(u_glowTex, uv);
			float a = g.a * u_main.a * u_look.y * op;
			c = vec4(u_main.rgb * g.rgb * a, a);
		}
	}
	float k = u_look.z;
	o = c * (1.0 - k) + vec4(0.0, 0.0, 0.0, k);
}`;

type BandGl = {
	program: WebGLProgram;
	loc: Record<string, WebGLUniformLocation | null>;
};

const SLASH_ALPHA = 0.50196;

class HpDisplay implements FxMod {
	private readonly slash: string | null;
	private readonly glow: string | null;
	private readonly state = hpState();
	private band: BandGl | null = null;
	private readonly turn: [number, number];

	constructor(
		data: ModData,
		private readonly env: ModEnv,
	) {
		this.slash = spritePid(
			data,
			data.named("SlashL", "GameObject")?.[0] ?? null,
		);
		this.glow = spritePid(data, data.named("GlowR", "GameObject")?.[0] ?? null);
		const a = (15 * Math.PI) / 180;
		this.turn = [Math.cos(a), Math.sin(a)];
	}

	needs(): string[] {
		const out: string[] = [];
		if (this.slash) out.push(this.slash);
		if (this.glow) out.push(this.glow);
		return out;
	}

	setup(ctx: FxContext) {
		const program = ctx.program("c8story:hpband", BAND_FS);
		const gl = ctx.gl;
		const loc: Record<string, WebGLUniformLocation | null> = {};
		for (const k of [
			"u_canvas",
			"u_band",
			"u_main",
			"u_look",
			"u_slashUv",
			"u_glowUv",
			"u_slash",
			"u_glowTex",
		]) {
			loc[k] = gl.getUniformLocation(program, k);
		}
		this.band = { program, loc };
	}

	frame(_t: number, _out: FxFrame) {}

	under(ctx: FxContext, t: number) {
		const model = sharedHp(this.env);
		const band = this.band;
		if (!model || !band) return;
		const st = model.at(t, this.state);
		if (!st.shown) return;
		const slash = this.slash ? ctx.sprite(this.slash) : null;
		const glow = this.glow ? ctx.sprite(this.glow) : null;
		if (!slash || !glow) return;
		const gl = ctx.gl;
		const loc = band.loc;
		// biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
		gl.useProgram(band.program);
		gl.uniform2f(
			loc.u_canvas ?? null,
			(TILE * ctx.world.halfW * 9) / 80,
			CANVAS_H,
		);
		gl.uniform4f(
			loc.u_band ?? null,
			(TILE / 2) * WIDE * st.s,
			st.slash,
			this.turn[0],
			this.turn[1],
		);
		gl.uniform4f(
			loc.u_main ?? null,
			st.main[0] ?? 1,
			st.main[1] ?? 1,
			st.main[2] ?? 1,
			st.main[3] ?? 1,
		);
		gl.uniform4f(
			loc.u_look ?? null,
			st.opacity,
			st.glow,
			st.cover,
			SLASH_ALPHA,
		);
		gl.uniform4f(
			loc.u_slashUv ?? null,
			slash.uv[0],
			slash.uv[1],
			slash.uv[2],
			slash.uv[3],
		);
		gl.uniform4f(
			loc.u_glowUv ?? null,
			glow.uv[0],
			glow.uv[1],
			glow.uv[2],
			glow.uv[3],
		);
		gl.uniform1i(loc.u_slash ?? null, 0);
		gl.uniform1i(loc.u_glowTex ?? null, 1);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, slash.tex.tex);
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, glow.tex.tex);
		gl.activeTexture(gl.TEXTURE0);
		ctx.blend("premul");
		ctx.quad();
	}
}

export const hpDisplay: ModFactory = (data, env) => new HpDisplay(data, env);
