import type { ModData } from "../../data";
import type { FxContext, FxTexture } from "../../engine";
import { Curve } from "../../track";
import type { CurveData } from "../../types";
import { clamp01, field, num, pidOf, rand, vec2 } from "./common";

type MinMax = {
	kind: number;
	lo: number;
	hi: number;
	a: Curve | null;
	b: Curve | null;
};

function minMax(v: unknown, d = 0): MinMax {
	const kind = num(field(v, "minMaxState"), 0);
	const hi = num(field(v, "scalar"), d);
	const lo = num(field(v, "minScalar"), hi);
	const a =
		kind === 1 || kind === 2
			? new Curve(field(v, "maxCurve") as CurveData)
			: null;
	const b = kind === 2 ? new Curve(field(v, "minCurve") as CurveData) : null;
	return { kind, lo, hi, a, b };
}

function at(m: MinMax, u: number, r: number): number {
	if (m.kind === 3) return m.lo + (m.hi - m.lo) * r;
	if (m.kind === 1 && m.a) return m.hi * m.a.evaluate(u);
	if (m.kind === 2 && m.a && m.b) {
		const lo = m.b.evaluate(u);
		return m.hi * (lo + (m.a.evaluate(u) - lo) * r);
	}
	return m.hi;
}

const STEPS = 256;

function integral(m: MinMax): Float32Array {
	const out = new Float32Array(STEPS + 1);
	let sum = 0;
	let prev = at(m, 0, 0.5);
	for (let i = 1; i <= STEPS; i++) {
		const v = at(m, i / STEPS, 0.5);
		sum += (prev + v) / (2 * STEPS);
		out[i] = sum;
		prev = v;
	}
	return out;
}

function lookup(table: Float32Array, u: number): number {
	const x = clamp01(u) * STEPS;
	const i = Math.min(STEPS - 1, Math.floor(x));
	const a = table[i] ?? 0;
	return a + ((table[i + 1] ?? a) - a) * (x - i);
}

type Grad = {
	ct: number[];
	c: number[];
	at: number[];
	a: number[];
	fixed: boolean;
};

function gradient(v: unknown): Grad {
	const nc = Math.max(1, Math.min(8, num(field(v, "m_NumColorKeys"), 2)));
	const na = Math.max(1, Math.min(8, num(field(v, "m_NumAlphaKeys"), 2)));
	const g: Grad = {
		ct: [],
		c: [],
		at: [],
		a: [],
		fixed: num(field(v, "m_Mode"), 0) === 1,
	};
	for (let i = 0; i < nc; i++) {
		const k = field(v, `key${i}`);
		g.ct.push(num(field(v, `ctime${i}`), 0) / 65535);
		g.c.push(
			num(field(k, "r"), 1),
			num(field(k, "g"), 1),
			num(field(k, "b"), 1),
		);
	}
	for (let i = 0; i < na; i++) {
		g.at.push(num(field(v, `atime${i}`), 0) / 65535);
		g.a.push(num(field(field(v, `key${i}`), "a"), 1));
	}
	return g;
}

function span(
	times: number[],
	u: number,
	fixed: boolean,
): [number, number, number] {
	const n = times.length;
	const first = times[0] ?? 0;
	if (u <= first || n === 1) return [0, 0, 0];
	for (let i = 1; i < n; i++) {
		const t1 = times[i] ?? 1;
		if (u <= t1) {
			const t0 = times[i - 1] ?? 0;
			if (fixed) return [i, i, 0];
			return [i - 1, i, t1 > t0 ? (u - t0) / (t1 - t0) : 1];
		}
	}
	return [n - 1, n - 1, 0];
}

function evalGrad(g: Grad, u: number, out: Float32Array, o: number) {
	const [i, j, f] = span(g.ct, u, g.fixed);
	for (let k = 0; k < 3; k++) {
		const a = g.c[3 * i + k] ?? 1;
		out[o + k] = a + ((g.c[3 * j + k] ?? a) - a) * f;
	}
	const [p, q, h] = span(g.at, u, g.fixed);
	const a = g.a[p] ?? 1;
	out[o + 3] = a + ((g.a[q] ?? a) - a) * h;
}

type Paint = { kind: number; max: Grad | null; color: Float32Array };

function paint(v: unknown): Paint {
	const kind = num(field(v, "minMaxState"), 0);
	const c = field(v, "maxColor");
	return {
		kind,
		max: kind === 0 || kind === 2 ? null : gradient(field(v, "maxGradient")),
		color: Float32Array.of(
			num(field(c, "r"), 1),
			num(field(c, "g"), 1),
			num(field(c, "b"), 1),
			num(field(c, "a"), 1),
		),
	};
}

function evalPaint(p: Paint, u: number, out: Float32Array, o: number) {
	if (p.max) evalGrad(p.max, u, out, o);
	else out.set(p.color, o);
}

type Trail = {
	life: MinMax;
	width: MinMax;
	sizeWidth: boolean;
	sizeLife: boolean;
	overLife: Paint;
	overTrail: Paint;
};

type Sys = {
	rate: number;
	burst: number;
	duration: number;
	life: MinMax;
	size: MinMax;
	speed: MinMax;
	gravity: number;
	start: Paint;
	shape: number;
	box: [number, number, number];
	angle: number;
	radius: number;
	thick: number;
	vx: { m: number; t: Float32Array } | null;
	vy: { m: number; t: Float32Array } | null;
	grow: MinMax | null;
	spin: [number, number, number];
	trail: Trail | null;
	sub: string | null;
	emitter: [number, number];
};

const GRAVITY = 9.81;

function on(m: unknown): boolean {
	return !!num(field(m, "enabled"), 0);
}

function readSys(ps: Record<string, unknown>, emitter: [number, number]): Sys {
	const init = ps.InitialModule;
	const em = ps.EmissionModule;
	const shape = ps.ShapeModule;
	const vel = ps.VelocityModule;
	const size = ps.SizeModule;
	const rot = ps.RotationModule;
	const bySpeed = ps.RotationBySpeedModule;
	const trail = ps.TrailModule;
	const sub = ps.SubModule;
	const bursts = field(em, "m_Bursts");
	const burst0 = Array.isArray(bursts) ? bursts[0] : null;
	const velAxis = (k: string) => {
		if (!on(vel)) return null;
		const m = minMax(field(vel, k));
		return { m: 1, t: integral(m) };
	};
	const spin: [number, number, number] = [0, 0, 0];
	for (const m of [rot, bySpeed]) {
		if (!on(m)) continue;
		spin[0] += at(minMax(field(m, "x")), 0, 0.5);
		spin[1] += at(minMax(field(m, "y")), 0, 0.5);
		spin[2] += at(minMax(field(m, "curve")), 0, 0.5);
	}
	const subs = field(sub, "subEmitters");
	const sub0 = on(sub) && Array.isArray(subs) ? subs[0] : null;
	return {
		rate: on(em) ? at(minMax(field(em, "rateOverTime")), 0, 0.5) : 0,
		burst: burst0 ? at(minMax(field(burst0, "countCurve")), 0, 0.5) : 0,
		duration: num(ps.lengthInSec, 5) || 5,
		life: minMax(field(init, "startLifetime"), 5),
		size: minMax(field(init, "startSize"), 1),
		speed: minMax(field(init, "startSpeed"), 5),
		gravity: at(minMax(field(init, "gravityModifier")), 0, 0.5) * GRAVITY,
		start: paint(field(init, "startColor")),
		shape: num(field(shape, "type"), 4),
		box: (() => {
			const s = field(shape, "m_Scale");
			return [
				num(field(s, "x"), 1),
				num(field(s, "y"), 1),
				num(field(s, "z"), 1),
			];
		})() as [number, number, number],
		angle: (num(field(shape, "angle"), 25) * Math.PI) / 180,
		radius: num(field(field(shape, "radius"), "value"), 1),
		thick: num(field(shape, "radiusThickness"), 1),
		vx: velAxis("x"),
		vy: velAxis("y"),
		grow: on(size) ? minMax(field(size, "curve"), 1) : null,
		spin,
		trail: on(trail)
			? {
					life: minMax(field(trail, "lifetime"), 1),
					width: minMax(field(trail, "widthOverTrail"), 1),
					sizeWidth: !!num(field(trail, "sizeAffectsWidth"), 1),
					sizeLife: !!num(field(trail, "sizeAffectsLifetime"), 0),
					overLife: paint(field(trail, "colorOverLifetime")),
					overTrail: paint(field(trail, "colorOverTrail")),
				}
			: null,
		sub: pidOf(field(sub0, "emitter")),
		emitter,
	};
}

type Flock = {
	n: number;
	birth: Float64Array;
	life: Float32Array;
	size: Float32Array;
	x: Float32Array;
	y: Float32Array;
	vx: Float32Array;
	vy: Float32Array;
	col: Float32Array;
	parent: Int32Array;
};

function flock(n: number): Flock {
	return {
		n,
		birth: new Float64Array(n),
		life: new Float32Array(n),
		size: new Float32Array(n),
		x: new Float32Array(n),
		y: new Float32Array(n),
		vx: new Float32Array(n),
		vy: new Float32Array(n),
		col: new Float32Array(n * 4),
		parent: new Int32Array(n),
	};
}

function coneDir(s: Sys, r1: number, r2: number, out: Float32Array) {
	const inner = 1 - clamp01(s.thick);
	const rho = Math.sqrt(inner * inner + (1 - inner * inner) * r1);
	const phi = 2 * Math.PI * r2;
	const theta = s.angle * rho;
	out[0] = rho * Math.cos(phi);
	out[1] = rho * Math.sin(phi);
	out[2] = Math.sin(theta) * Math.cos(phi);
	out[3] = Math.sin(theta) * Math.sin(phi);
}

function emitTimes(from: number, to: number, rate: number): number {
	return rate > 0 && to > from ? Math.ceil((to - from) * rate - 1e-9) : 0;
}

const SEED_UP = 0x5107;
const SEED_TAIL = 0x7a11;
const SEED_BOOM = 0xb00e;
const SEED_SPARK = 0x59a4;

function position(
	s: Sys,
	f: Flock,
	i: number,
	age: number,
	out: Float32Array,
	o: number,
) {
	const life = f.life[i] ?? 1;
	const u = age / life;
	let x = (f.x[i] ?? 0) + (f.vx[i] ?? 0) * age;
	let y = (f.y[i] ?? 0) + (f.vy[i] ?? 0) * age - 0.5 * s.gravity * age * age;
	if (s.vx) x += life * lookup(s.vx.t, u);
	if (s.vy) y += life * lookup(s.vy.t, u);
	out[o] = x;
	out[o + 1] = y;
}

const CAP_MESH = 128;
const CAP_SPRITE = 1024;
const CAP_VERT = 24576;
const MESH_STRIDE = 17;
const QUAD_STRIDE = 7;
const VERT_STRIDE = 8;
const UP_SEGMENTS = 12;
const SPARK_SEGMENTS = 8;

const CUBE_VS = `#version 300 es
layout(location = 0) in vec3 a_pos;
layout(location = 1) in float a_v;
layout(location = 2) in vec4 a_center;
layout(location = 3) in vec3 a_r0;
layout(location = 4) in vec3 a_r1;
layout(location = 5) in vec3 a_r2;
layout(location = 6) in vec4 a_color;
uniform vec2 u_world;
out float v_v;
out vec4 v_color;
void main() {
	vec3 p = mat3(a_r0, a_r1, a_r2) * (a_pos * a_center.w);
	gl_Position = vec4((a_center.xy + p.xy) / u_world, 0.0, 1.0);
	v_v = a_v;
	v_color = a_color;
}`;

const CUBE_FS = `#version 300 es
precision mediump float;
in float v_v;
in vec4 v_color;
uniform vec3 u_cube;
out vec4 o;
void main() {
	float a = (v_v <= u_cube.x ? u_cube.y : u_cube.z) * v_color.a;
	o = vec4(v_color.rgb * a, 0.0);
}`;

const QUAD_VS = `#version 300 es
layout(location = 0) in vec2 a_corner;
layout(location = 1) in vec3 a_inst;
layout(location = 2) in vec4 a_color;
uniform vec2 u_world;
out vec2 v_uv;
out vec4 v_color;
void main() {
	v_uv = a_corner * 0.5 + 0.5;
	gl_Position = vec4((a_inst.xy + a_corner * a_inst.z) / u_world, 0.0, 1.0);
	v_color = a_color;
}`;

const GLOW_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec4 v_color;
uniform vec2 u_glow;
out vec4 o;
void main() {
	vec2 p = v_uv * 2.0 - 1.0;
	float r2 = dot(p, p);
	if (r2 >= 1.0) discard;
	float s = sqrt(1.0 - r2);
	float k = u_glow.x;
	float z = k * s / sqrt(r2 + k * k * s * s);
	float g = smoothstep(0.0, 1.0, z);
	float a = v_color.a * u_glow.y * g;
	o = vec4(v_color.rgb * u_glow.y * a, 0.0);
}`;

const SPRITE_FS = `#version 300 es
precision mediump float;
in vec2 v_uv;
in vec4 v_color;
uniform sampler2D u_tex;
out vec4 o;
void main() {
	vec4 c = texture(u_tex, v_uv) * v_color;
	o = vec4(c.rgb * c.a, c.a);
}`;

const RIBBON_VS = `#version 300 es
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;
layout(location = 2) in vec4 a_color;
uniform vec2 u_world;
out vec2 v_uv;
out vec4 v_color;
void main() {
	gl_Position = vec4(a_pos / u_world, 0.0, 1.0);
	v_uv = a_uv;
	v_color = a_color;
}`;

const RIBBON_FS = `#version 300 es
precision mediump float;
in vec2 v_uv;
in vec4 v_color;
uniform sampler2D u_tex;
out vec4 o;
void main() {
	o = v_color * texture(u_tex, v_uv) * v_color.a;
}`;

type Gl = {
	cube: WebGLProgram;
	glow: WebGLProgram;
	sprite: WebGLProgram;
	ribbon: WebGLProgram;
	cubeVao: WebGLVertexArrayObject;
	quadVao: WebGLVertexArrayObject;
	ribbonVao: WebGLVertexArrayObject;
	buffers: WebGLBuffer[];
	meshBuf: WebGLBuffer;
	glowBuf: WebGLBuffer;
	spriteBuf: WebGLBuffer;
	vertBuf: WebGLBuffer;
	cubeVerts: number;
	loc: Record<string, WebGLUniformLocation | null>;
};

export type Times = { play: number; boom: number; stop: number };

export class Particles {
	private readonly up: Sys | null;
	private readonly tail: Sys | null;
	private readonly boom: Sys | null;
	private readonly spark: Sys | null;
	private readonly ups: Flock;
	private readonly tails: Flock;
	private readonly booms: Flock;
	private readonly sparks: Flock;
	private readonly cubeGeo: Float32Array;
	private readonly meshR: number;
	private readonly cubeLook: [number, number, number];
	private readonly glowLook: [number, number, number];
	private readonly spotTex: string | null;
	private readonly trailTex: string | null;
	private readonly meshData = new Float32Array(CAP_MESH * MESH_STRIDE);
	private readonly glowData = new Float32Array(CAP_MESH * QUAD_STRIDE);
	private readonly spriteData = new Float32Array(CAP_SPRITE * QUAD_STRIDE);
	private readonly vertData = new Float32Array(CAP_VERT * VERT_STRIDE);
	private readonly pts = new Float32Array(2 * (UP_SEGMENTS + 1));
	private readonly side = new Float32Array(4 * (UP_SEGMENTS + 1));
	private readonly c0 = new Float32Array(4);
	private readonly c1 = new Float32Array(4);
	private readonly cone = new Float32Array(4);
	private readonly here = new Float32Array(2);
	private gl: Gl | null = null;
	private trail: Trail | null = null;
	private upMesh = 0;
	private upGlow = 0;
	private upVerts = 0;
	private nMesh = 0;
	private nGlow = 0;
	private nSprite = 0;
	private nVert = 0;

	constructor(
		data: ModData,
		particlesGo: string | null,
		private readonly times: Times,
	) {
		const scaler = data.component(
			particlesGo,
			"UnityEngine.UI.CanvasScaler",
		)?.[1].data;
		const ref = vec2(scaler?.m_ReferenceResolution, 800, 600);
		const match = num(scaler?.m_MatchWidthOrHeight, 1);
		const aspect = 16 / 9;
		const unit = 10 * (aspect / ref[0]) ** (1 - match) * (1 / ref[1]) ** match;
		const canvas: [number, number] = [(10 * aspect) / unit, 10 / unit];
		const sysOf = (name: string): [Sys | null, string | null] => {
			const go = data.named(name, "GameObject")?.[0] ?? null;
			const ps = data.component(go, "ParticleSystem");
			if (!ps) return [null, go];
			const rt = data.obj(data.transform(go))?.data;
			const anchor = vec2(rt?.m_AnchorMin, 0.5, 0.5);
			const pos = vec2(rt?.m_AnchoredPosition, 0, 0);
			const emitter: [number, number] = [
				((anchor[0] - 0.5) * canvas[0] + pos[0]) * unit,
				((anchor[1] - 0.5) * canvas[1] + pos[1]) * unit,
			];
			return [readSys(ps[1].data, emitter), go];
		};
		const [up, upGo] = sysOf("ShootUp");
		const [boom] = sysOf("Explode");
		const subOf = (s: Sys | null): Sys | null => {
			const o = s?.sub ? data.obj(s.sub) : null;
			return o ? readSys(o.data, [0, 0]) : null;
		};
		this.up = up;
		this.boom = boom;
		this.tail = subOf(up);
		this.spark = subOf(boom);
		const material = (go: string | null, k: number) => {
			const r = data.component(go, "ParticleSystemRenderer")?.[1].data;
			const list = r?.m_Materials;
			return Array.isArray(list) ? data.ref(list[k]) : null;
		};
		const texOf = (m: ReturnType<typeof material>) => {
			const envs = field(m?.data.m_SavedProperties, "m_TexEnvs");
			if (!Array.isArray(envs)) return null;
			for (const e of envs) {
				if (Array.isArray(e) && e[0] === "_MainTex") {
					return pidOf(field(e[1], "m_Texture"));
				}
			}
			return null;
		};
		const cubeMat = material(upGo, 0);
		const floats = field(cubeMat?.data.m_SavedProperties, "m_Floats");
		const prop = (k: string, d: number) => {
			if (Array.isArray(floats)) {
				for (const e of floats)
					if (Array.isArray(e) && e[0] === k) return num(e[1], d);
			}
			return d;
		};
		this.cubeLook = [
			prop("_EdgeSize", 0.158),
			prop("_Transparent", 0.075),
			prop("_BodyTransparent", 0.269),
		];
		this.glowLook = [
			prop("_GlowSize", -4.2),
			1 - prop("_Smooth", 0.918),
			prop("_GlowBrightness", 1.15),
		];
		this.trailTex = texOf(material(upGo, 1));
		const tailGo = this.up?.sub ? data.gameObject(this.up.sub) : null;
		this.spotTex = texOf(material(tailGo, 0));
		const mesh = data.ofType("Mesh")[0]?.[1].data;
		const [geo, r] = cubeOf(mesh);
		this.cubeGeo = geo;
		this.meshR = r;
		this.ups = this.makeUps();
		this.tails = this.makeTails();
		this.booms = this.makeBooms();
		this.sparks = this.makeSparks();
	}

	needs(): string[] {
		const out: string[] = [];
		if (this.spotTex) out.push(this.spotTex);
		if (this.trailTex) out.push(this.trailTex);
		return out;
	}

	private makeUps(): Flock {
		const s = this.up;
		const { play, stop } = this.times;
		const n = s ? emitTimes(play, stop, s.rate) : 0;
		const f = flock(n);
		if (!s) return f;
		for (let i = 0; i < n; i++) {
			const b = play + i / s.rate;
			f.birth[i] = b;
			f.life[i] = at(s.life, 0, rand(SEED_UP, i, 0));
			f.size[i] = at(s.size, 0, rand(SEED_UP, i, 1));
			f.x[i] = s.emitter[0] + (rand(SEED_UP, i, 2) - 0.5) * s.box[0];
			f.y[i] = s.emitter[1] + (rand(SEED_UP, i, 3) - 0.5) * s.box[1];
			evalPaint(s.start, ((b - play) % s.duration) / s.duration, f.col, 4 * i);
		}
		return f;
	}

	private makeTails(): Flock {
		const s = this.tail;
		const up = this.up;
		const p = this.ups;
		if (!s || !up) return flock(0);
		let n = 0;
		for (let i = 0; i < p.n; i++) n += emitTimes(0, p.life[i] ?? 0, s.rate);
		const f = flock(n);
		const pos = new Float32Array(2);
		let k = 0;
		for (let i = 0; i < p.n; i++) {
			const m = emitTimes(0, p.life[i] ?? 0, s.rate);
			for (let j = 0; j < m; j++, k++) {
				const age = j / s.rate;
				position(up, p, i, age, pos, 0);
				f.birth[k] = (p.birth[i] ?? 0) + age;
				f.life[k] = at(s.life, 0, rand(SEED_TAIL, k, 0));
				f.size[k] = at(s.size, 0, rand(SEED_TAIL, k, 1)) * (p.size[i] ?? 0);
				coneDir(s, rand(SEED_TAIL, k, 2), rand(SEED_TAIL, k, 3), this.cone);
				const speed = at(s.speed, 0, rand(SEED_TAIL, k, 4));
				f.x[k] = (pos[0] ?? 0) + (this.cone[0] ?? 0) * s.radius;
				f.y[k] = (pos[1] ?? 0) + (this.cone[1] ?? 0) * s.radius;
				f.vx[k] = (this.cone[2] ?? 0) * speed;
				f.vy[k] = (this.cone[3] ?? 0) * speed;
				f.parent[k] = i;
				evalPaint(s.start, 0, f.col, 4 * k);
				for (let c = 0; c < 4; c++) {
					f.col[4 * k + c] = (f.col[4 * k + c] ?? 1) * (p.col[4 * i + c] ?? 1);
				}
			}
		}
		return f;
	}

	private makeBooms(): Flock {
		const s = this.boom;
		const { boom, stop } = this.times;
		const n = s ? emitTimes(boom, stop, s.rate) : 0;
		const f = flock(n);
		if (!s) return f;
		for (let i = 0; i < n; i++) {
			const b = boom + i / s.rate;
			f.birth[i] = b;
			f.life[i] = at(s.life, 0, rand(SEED_BOOM, i, 0));
			f.size[i] = at(s.size, 0, rand(SEED_BOOM, i, 1));
			f.x[i] = s.emitter[0] + (rand(SEED_BOOM, i, 2) - 0.5) * s.box[0];
			f.y[i] = s.emitter[1] + (rand(SEED_BOOM, i, 3) - 0.5) * s.box[1];
			evalPaint(s.start, ((b - boom) % s.duration) / s.duration, f.col, 4 * i);
		}
		return f;
	}

	private makeSparks(): Flock {
		const s = this.spark;
		const p = this.booms;
		if (!s) return flock(0);
		const per = Math.max(0, Math.round(s.burst));
		const f = flock(per * p.n);
		for (let i = 0; i < p.n; i++) {
			for (let j = 0; j < per; j++) {
				const k = i * per + j;
				f.birth[k] = p.birth[i] ?? 0;
				f.life[k] = at(s.life, 0, rand(SEED_SPARK, k, 0));
				f.size[k] = at(s.size, 0, rand(SEED_SPARK, k, 1));
				coneDir(s, rand(SEED_SPARK, k, 2), rand(SEED_SPARK, k, 3), this.cone);
				const speed = at(s.speed, 0, rand(SEED_SPARK, k, 4));
				f.x[k] = (p.x[i] ?? 0) + (this.cone[0] ?? 0) * s.radius;
				f.y[k] = (p.y[i] ?? 0) + (this.cone[1] ?? 0) * s.radius;
				f.vx[k] = (this.cone[2] ?? 0) * speed;
				f.vy[k] = (this.cone[3] ?? 0) * speed;
				f.parent[k] = i;
			}
		}
		return f;
	}

	setup(ctx: FxContext) {
		const gl = ctx.gl;
		const make = () => {
			const b = gl.createBuffer();
			if (!b) throw new Error("chapter8-story: buffer");
			return b;
		};
		const vao = () => {
			const v = gl.createVertexArray();
			if (!v) throw new Error("chapter8-story: vao");
			return v;
		};
		const cube = ctx.program("c8story:cube", CUBE_FS, CUBE_VS);
		const glow = ctx.program("c8story:glow", GLOW_FS, QUAD_VS);
		const sprite = ctx.program("c8story:sprite", SPRITE_FS, QUAD_VS);
		const ribbon = ctx.program("c8story:ribbon", RIBBON_FS, RIBBON_VS);
		const cubeGeo = make();
		const meshBuf = make();
		const quadBuf = make();
		const cornerBuf = make();
		const vertBuf = make();
		const glowBuf = make();
		const cubeVao = vao();
		const quadVao = vao();
		const ribbonVao = vao();
		gl.bindVertexArray(cubeVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, cubeGeo);
		gl.bufferData(gl.ARRAY_BUFFER, this.cubeGeo, gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
		gl.enableVertexAttribArray(1);
		gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
		gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf);
		gl.bufferData(gl.ARRAY_BUFFER, this.meshData.byteLength, gl.DYNAMIC_DRAW);
		for (let a = 2; a <= 6; a++) {
			gl.enableVertexAttribArray(a);
			gl.vertexAttribDivisor(a, 1);
		}
		gl.bindVertexArray(quadVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
		gl.bufferData(
			gl.ARRAY_BUFFER,
			Float32Array.of(-1, -1, 1, -1, -1, 1, 1, 1),
			gl.STATIC_DRAW,
		);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
		gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
		gl.bufferData(gl.ARRAY_BUFFER, this.spriteData.byteLength, gl.DYNAMIC_DRAW);
		gl.bindBuffer(gl.ARRAY_BUFFER, glowBuf);
		gl.bufferData(gl.ARRAY_BUFFER, this.glowData.byteLength, gl.DYNAMIC_DRAW);
		for (let a = 1; a <= 2; a++) {
			gl.enableVertexAttribArray(a);
			gl.vertexAttribDivisor(a, 1);
		}
		gl.bindVertexArray(ribbonVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, vertBuf);
		gl.bufferData(gl.ARRAY_BUFFER, this.vertData.byteLength, gl.DYNAMIC_DRAW);
		const vs = VERT_STRIDE * 4;
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, vs, 0);
		gl.enableVertexAttribArray(1);
		gl.vertexAttribPointer(1, 2, gl.FLOAT, false, vs, 8);
		gl.enableVertexAttribArray(2);
		gl.vertexAttribPointer(2, 4, gl.FLOAT, false, vs, 16);
		gl.bindVertexArray(null);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		const loc: Record<string, WebGLUniformLocation | null> = {
			cubeWorld: gl.getUniformLocation(cube, "u_world"),
			cubeLook: gl.getUniformLocation(cube, "u_cube"),
			glowWorld: gl.getUniformLocation(glow, "u_world"),
			glowLook: gl.getUniformLocation(glow, "u_glow"),
			spriteWorld: gl.getUniformLocation(sprite, "u_world"),
			spriteTex: gl.getUniformLocation(sprite, "u_tex"),
			ribbonWorld: gl.getUniformLocation(ribbon, "u_world"),
			ribbonTex: gl.getUniformLocation(ribbon, "u_tex"),
		};
		this.gl = {
			cube,
			glow,
			sprite,
			ribbon,
			cubeVao,
			quadVao,
			ribbonVao,
			buffers: [cubeGeo, meshBuf, quadBuf, cornerBuf, vertBuf, glowBuf],
			meshBuf,
			glowBuf,
			spriteBuf: quadBuf,
			vertBuf,
			cubeVerts: this.cubeGeo.length / 4,
			loc,
		};
	}

	dispose(ctx: FxContext) {
		const g = this.gl;
		if (!g) return;
		const gl = ctx.gl;
		for (const b of g.buffers) gl.deleteBuffer(b);
		gl.deleteVertexArray(g.cubeVao);
		gl.deleteVertexArray(g.quadVao);
		gl.deleteVertexArray(g.ribbonVao);
		this.gl = null;
	}

	private pushMesh(
		x: number,
		y: number,
		size: number,
		ax: number,
		ay: number,
		az: number,
		col: Float32Array,
		o: number,
	) {
		if (this.nMesh >= CAP_MESH) return;
		const d = this.meshData;
		const b = this.nMesh * MESH_STRIDE;
		d[b] = x;
		d[b + 1] = y;
		d[b + 2] = 0;
		d[b + 3] = size;
		const cx = Math.cos(ax);
		const sx = Math.sin(ax);
		const cy = Math.cos(ay);
		const sy = Math.sin(ay);
		const cz = Math.cos(az);
		const sz = Math.sin(az);
		d[b + 4] = cy * cz + sy * sx * sz;
		d[b + 5] = cx * sz;
		d[b + 6] = -sy * cz + cy * sx * sz;
		d[b + 7] = -cy * sz + sy * sx * cz;
		d[b + 8] = cx * cz;
		d[b + 9] = sy * sz + cy * sx * cz;
		d[b + 10] = sy * cx;
		d[b + 11] = -sx;
		d[b + 12] = cy * cx;
		d[b + 13] = col[o] ?? 1;
		d[b + 14] = col[o + 1] ?? 1;
		d[b + 15] = col[o + 2] ?? 1;
		d[b + 16] = col[o + 3] ?? 1;
		this.nMesh++;
	}

	private pushGlow(
		x: number,
		y: number,
		half: number,
		col: Float32Array,
		o: number,
	) {
		if (this.nGlow >= CAP_MESH || half <= 0) return;
		quad(this.glowData, this.nGlow, x, y, half, col, o);
		this.nGlow++;
	}

	private pushSprite(
		x: number,
		y: number,
		half: number,
		col: Float32Array,
		o: number,
	) {
		if (this.nSprite >= CAP_SPRITE) return;
		quad(this.spriteData, this.nSprite, x, y, half, col, o);
		this.nSprite++;
	}

	private ribbon(
		s: Sys,
		t: Trail,
		f: Flock,
		i: number,
		age: number,
		tailAge: number,
		width: number,
		segs: number,
	) {
		const pts = this.pts;
		const side = this.side;
		const life = f.life[i] ?? 1;
		if (!(age - tailAge > 1e-4) || width <= 0) return;
		if (this.nVert + segs * 6 > CAP_VERT) return;
		for (let k = 0; k <= segs; k++) {
			position(s, f, i, age - ((age - tailAge) * k) / segs, pts, 2 * k);
		}
		const half = width / 2;
		for (let k = 0; k <= segs; k++) {
			const a = Math.max(0, k - 1);
			const b = Math.min(segs, k + 1);
			let dx = (pts[2 * a] ?? 0) - (pts[2 * b] ?? 0);
			let dy = (pts[2 * a + 1] ?? 0) - (pts[2 * b + 1] ?? 0);
			const len = Math.hypot(dx, dy);
			if (len > 1e-6) {
				dx /= len;
				dy /= len;
			} else {
				dx = 0;
				dy = 1;
			}
			const px = pts[2 * k] ?? 0;
			const py = pts[2 * k + 1] ?? 0;
			side[4 * k] = px - dy * half;
			side[4 * k + 1] = py + dx * half;
			side[4 * k + 2] = px + dy * half;
			side[4 * k + 3] = py - dx * half;
		}
		evalPaint(t.overLife, age / life, this.c0, 0);
		this.trail = t;
		for (let k = 0; k < segs; k++) {
			this.put(k, 0, segs);
			this.put(k, 1, segs);
			this.put(k + 1, 0, segs);
			this.put(k, 1, segs);
			this.put(k + 1, 1, segs);
			this.put(k + 1, 0, segs);
		}
	}

	private put(k: number, right: number, segs: number) {
		const v = this.vertData;
		const side = this.side;
		const b = this.nVert * VERT_STRIDE;
		const u = k / segs;
		const c0 = this.c0;
		const c1 = this.c1;
		if (this.trail) evalPaint(this.trail.overTrail, u, c1, 0);
		else c1.fill(1);
		v[b] = side[4 * k + 2 * right] ?? 0;
		v[b + 1] = side[4 * k + 2 * right + 1] ?? 0;
		v[b + 2] = u;
		v[b + 3] = right;
		v[b + 4] = (c0[0] ?? 1) * (c1[0] ?? 1);
		v[b + 5] = (c0[1] ?? 1) * (c1[1] ?? 1);
		v[b + 6] = (c0[2] ?? 1) * (c1[2] ?? 1);
		v[b + 7] = (c0[3] ?? 1) * (c1[3] ?? 1);
		this.nVert++;
	}

	private gather(t: number) {
		this.nMesh = 0;
		this.nGlow = 0;
		this.nSprite = 0;
		this.nVert = 0;
		const here = this.here;
		const up = this.up;
		const f = this.ups;
		if (up) {
			for (let i = 0; i < f.n; i++) {
				const age = t - (f.birth[i] ?? 0);
				const life = f.life[i] ?? 0;
				if (age < 0 || age >= life) continue;
				position(up, f, i, age, here, 0);
				const size = f.size[i] ?? 0;
				const x = here[0] ?? 0;
				const y = here[1] ?? 0;
				this.pushMesh(
					x,
					y,
					size,
					up.spin[0] * age,
					up.spin[1] * age,
					up.spin[2] * age,
					f.col,
					4 * i,
				);
				const r = size * this.meshR + this.glowLook[0] * size;
				this.pushGlow(x, y, r, f.col, 4 * i);
			}
		}
		this.upMesh = this.nMesh;
		this.upGlow = this.nGlow;
		if (up?.trail) {
			const tr = up.trail;
			for (let i = 0; i < f.n; i++) {
				const age = t - (f.birth[i] ?? 0);
				const life = f.life[i] ?? 0;
				if (age < 0 || age >= life) continue;
				const size = f.size[i] ?? 0;
				const keep = at(tr.life, 0, 0.5) * life * (tr.sizeLife ? size : 1);
				const width = at(tr.width, 0, 0.5) * (tr.sizeWidth ? size : 1);
				this.ribbon(
					up,
					tr,
					f,
					i,
					age,
					Math.max(0, age - keep),
					width,
					UP_SEGMENTS,
				);
			}
		}
		this.upVerts = this.nVert;
		const tail = this.tail;
		const tf = this.tails;
		if (tail) {
			for (let k = 0; k < tf.n; k++) {
				const age = t - (tf.birth[k] ?? 0);
				const life = tf.life[k] ?? 0;
				if (age < 0 || age >= life) continue;
				const grow = tail.grow ? at(tail.grow, age / life, 0.5) : 1;
				const size = (tf.size[k] ?? 0) * grow;
				if (size <= 0) continue;
				position(tail, tf, k, age, here, 0);
				this.pushSprite(here[0] ?? 0, here[1] ?? 0, size / 2, tf.col, 4 * k);
			}
		}
		const boom = this.boom;
		const bf = this.booms;
		if (boom) {
			for (let i = 0; i < bf.n; i++) {
				const age = t - (bf.birth[i] ?? 0);
				const life = bf.life[i] ?? 0;
				if (age < 0 || age >= life) continue;
				const grow = boom.grow ? at(boom.grow, age / life, 0.5) : 1;
				const size = (bf.size[i] ?? 0) * grow;
				if (size <= 0) continue;
				const x = bf.x[i] ?? 0;
				const y = bf.y[i] ?? 0;
				this.pushMesh(x, y, size, 0, 0, 0, bf.col, 4 * i);
				this.pushGlow(x, y, size * this.meshR, bf.col, 4 * i);
			}
		}
		const spark = this.spark;
		const sf = this.sparks;
		if (spark?.trail) {
			const tr = spark.trail;
			for (let k = 0; k < sf.n; k++) {
				const age = t - (sf.birth[k] ?? 0);
				const life = sf.life[k] ?? 0;
				if (age < 0 || age >= life) continue;
				const grow = spark.grow ? at(spark.grow, age / life, 0.5) : 1;
				const size = (sf.size[k] ?? 0) * grow;
				const keep = at(tr.life, 0, 0.5) * life * (tr.sizeLife ? size : 1);
				const width = at(tr.width, 0, 0.5) * (tr.sizeWidth ? size : 1);
				this.ribbon(
					spark,
					tr,
					sf,
					k,
					age,
					Math.max(0, age - keep),
					width,
					SPARK_SEGMENTS,
				);
			}
		}
	}

	draw(ctx: FxContext, t: number) {
		const g = this.gl;
		if (!g || t < this.times.play) return;
		this.gather(t);
		if (!this.nMesh && !this.nGlow && !this.nSprite && !this.nVert) return;
		const gl = ctx.gl;
		gl.bindBuffer(gl.ARRAY_BUFFER, g.meshBuf);
		gl.bufferSubData(
			gl.ARRAY_BUFFER,
			0,
			this.meshData,
			0,
			this.nMesh * MESH_STRIDE,
		);
		gl.bindBuffer(gl.ARRAY_BUFFER, g.glowBuf);
		gl.bufferSubData(
			gl.ARRAY_BUFFER,
			0,
			this.glowData,
			0,
			this.nGlow * QUAD_STRIDE,
		);
		gl.bindBuffer(gl.ARRAY_BUFFER, g.spriteBuf);
		gl.bufferSubData(
			gl.ARRAY_BUFFER,
			0,
			this.spriteData,
			0,
			this.nSprite * QUAD_STRIDE,
		);
		gl.bindBuffer(gl.ARRAY_BUFFER, g.vertBuf);
		gl.bufferSubData(
			gl.ARRAY_BUFFER,
			0,
			this.vertData,
			0,
			this.nVert * VERT_STRIDE,
		);
		this.drawMeshes(ctx, g, 0, this.upMesh);
		this.drawGlows(ctx, g, 0, this.upGlow);
		this.drawRibbons(ctx, g, 0, this.upVerts);
		this.drawSprites(ctx, g);
		this.drawMeshes(ctx, g, this.upMesh, this.nMesh - this.upMesh);
		this.drawGlows(ctx, g, this.upGlow, this.nGlow - this.upGlow);
		this.drawRibbons(ctx, g, this.upVerts, this.nVert - this.upVerts);
		gl.bindVertexArray(null);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		ctx.blend("premul");
	}

	private drawMeshes(ctx: FxContext, g: Gl, first: number, count: number) {
		if (count <= 0 || g.cubeVerts <= 0) return;
		const gl = ctx.gl;
		// biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
		gl.useProgram(g.cube);
		gl.uniform2f(g.loc.cubeWorld ?? null, ctx.world.halfW, ctx.world.halfH);
		gl.uniform3f(
			g.loc.cubeLook ?? null,
			this.cubeLook[0],
			this.cubeLook[1],
			this.cubeLook[2],
		);
		gl.bindVertexArray(g.cubeVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, g.meshBuf);
		const s = MESH_STRIDE * 4;
		const base = first * s;
		gl.vertexAttribPointer(2, 4, gl.FLOAT, false, s, base);
		gl.vertexAttribPointer(3, 3, gl.FLOAT, false, s, base + 16);
		gl.vertexAttribPointer(4, 3, gl.FLOAT, false, s, base + 28);
		gl.vertexAttribPointer(5, 3, gl.FLOAT, false, s, base + 40);
		gl.vertexAttribPointer(6, 4, gl.FLOAT, false, s, base + 52);
		ctx.blend("add");
		gl.drawArraysInstanced(gl.TRIANGLES, 0, g.cubeVerts, count);
	}

	private drawQuads(
		gl: WebGL2RenderingContext,
		g: Gl,
		buf: WebGLBuffer,
		first: number,
		count: number,
	) {
		gl.bindVertexArray(g.quadVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, buf);
		const s = QUAD_STRIDE * 4;
		gl.vertexAttribPointer(1, 3, gl.FLOAT, false, s, first * s);
		gl.vertexAttribPointer(2, 4, gl.FLOAT, false, s, first * s + 12);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
	}

	private drawGlows(ctx: FxContext, g: Gl, first: number, count: number) {
		if (count <= 0) return;
		const gl = ctx.gl;
		// biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
		gl.useProgram(g.glow);
		gl.uniform2f(g.loc.glowWorld ?? null, ctx.world.halfW, ctx.world.halfH);
		gl.uniform2f(g.loc.glowLook ?? null, this.glowLook[1], this.glowLook[2]);
		ctx.blend("add");
		this.drawQuads(gl, g, g.glowBuf, first, count);
	}

	private drawSprites(ctx: FxContext, g: Gl) {
		const tex = this.spotTex ? ctx.texture(this.spotTex) : null;
		if (!tex || this.nSprite <= 0) return;
		const gl = ctx.gl;
		// biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
		gl.useProgram(g.sprite);
		gl.uniform2f(g.loc.spriteWorld ?? null, ctx.world.halfW, ctx.world.halfH);
		gl.uniform1i(g.loc.spriteTex ?? null, 0);
		bindTex(gl, tex);
		ctx.blend("premul");
		this.drawQuads(gl, g, g.spriteBuf, 0, this.nSprite);
	}

	private drawRibbons(ctx: FxContext, g: Gl, first: number, count: number) {
		const tex = this.trailTex ? ctx.texture(this.trailTex) : null;
		if (count <= 0 || !tex) return;
		const gl = ctx.gl;
		// biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
		gl.useProgram(g.ribbon);
		gl.uniform2f(g.loc.ribbonWorld ?? null, ctx.world.halfW, ctx.world.halfH);
		gl.uniform1i(g.loc.ribbonTex ?? null, 0);
		bindTex(gl, tex);
		ctx.blend("premul");
		gl.bindVertexArray(g.ribbonVao);
		gl.drawArrays(gl.TRIANGLES, first, count);
	}
}

function quad(
	data: Float32Array,
	n: number,
	x: number,
	y: number,
	half: number,
	col: Float32Array,
	o: number,
) {
	const b = n * QUAD_STRIDE;
	data[b] = x;
	data[b + 1] = y;
	data[b + 2] = half;
	data[b + 3] = col[o] ?? 1;
	data[b + 4] = col[o + 1] ?? 1;
	data[b + 5] = col[o + 2] ?? 1;
	data[b + 6] = col[o + 3] ?? 1;
}

function bindTex(gl: WebGL2RenderingContext, tex: FxTexture) {
	gl.activeTexture(gl.TEXTURE0);
	gl.bindTexture(gl.TEXTURE_2D, tex.tex);
}

function cubeOf(
	mesh: Record<string, unknown> | undefined,
): [Float32Array, number] {
	const p = Array.isArray(mesh?.positions) ? (mesh.positions as number[]) : [];
	const uv = Array.isArray(mesh?.uv) ? (mesh.uv as number[]) : [];
	const idx = Array.isArray(mesh?.indices) ? (mesh.indices as number[]) : [];
	const n = Math.floor(p.length / 3);
	let far = 0;
	for (let i = 0; i < n; i++) {
		far = Math.max(
			far,
			Math.hypot(p[3 * i] ?? 0, p[3 * i + 1] ?? 0, p[3 * i + 2] ?? 0),
		);
	}
	const out: number[] = [];
	for (let t = 0; t + 2 < idx.length; t += 3) {
		let inner = true;
		for (let k = 0; k < 3; k++) {
			const i = idx[t + k] ?? 0;
			const r = Math.hypot(p[3 * i] ?? 0, p[3 * i + 1] ?? 0, p[3 * i + 2] ?? 0);
			if (r > far * 0.5) inner = false;
		}
		if (!inner) continue;
		for (let k = 0; k < 3; k++) {
			const i = idx[t + k] ?? 0;
			out.push(
				p[3 * i] ?? 0,
				p[3 * i + 1] ?? 0,
				p[3 * i + 2] ?? 0,
				uv[2 * i + 1] ?? 0,
			);
		}
	}
	if (!out.length) {
		const c = [-1, 1];
		for (const x of c)
			for (const y of c) for (const z of c) out.push(x, y, z, 1);
	}
	return [Float32Array.from(out), far || 10];
}
