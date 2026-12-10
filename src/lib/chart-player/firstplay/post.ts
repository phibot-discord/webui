import {
	BAND_FS,
	BLOOM_LUM_FS,
	BLOOM_MIX_FS,
	COPY_FS,
	DOG_FS,
	DOG_VS,
	ESC_FS,
	GLITCH_FS,
	GLITCH_VS,
	KAWASE_DOWN_FS,
	KAWASE_UP_FS,
	LENS_FS,
	NOISE_FS,
	QUAD_VS,
	RADIAL_DOWN_FS,
	RADIAL_MIX_FS,
	RGB_SHIFT_FS,
	SLASH_FS,
	VIGNETTE_FS,
} from "./post-glsl";

export type PostKind =
	| "Exposure_Saturate_ContrastSettings"
	| "BloomSettings"
	| "RadialBlurSettings"
	| "VignettePlusSettings"
	| "SimpleVignetteSettings"
	| "RGBShiftSettings"
	| "GlitchSettings"
	| "GlitchDogSettings"
	| "LensDistortionSettings"
	| "LightBandSettings"
	| "DimensionSlashSettings";

export type PostStep = {
	kind: PostKind;
	s: Record<string, unknown>;
	id?: string;
};

export type PostTexture = {
	tex: WebGLTexture;
	w: number;
	h: number;
	layers: number;
	array: boolean;
};

export type PostSource = { tex: WebGLTexture; w: number; h: number };

export type PostOutput = {
	fb: WebGLFramebuffer | null;
	x: number;
	y: number;
	w: number;
	h: number;
};

export type PostEnv = {
	time: number;
	texture(pid: string): PostTexture | null;
};

type ProgKey =
	| "copy"
	| "esc"
	| "bloomLum"
	| "kawaseDown"
	| "kawaseUp"
	| "bloomMix"
	| "radialDown"
	| "radialMix"
	| "rgbShift"
	| "vignette"
	| "noise"
	| "glitch"
	| "dog"
	| "lens"
	| "band"
	| "slash";

type Prog = { p: WebGLProgram; loc: Map<string, WebGLUniformLocation | null> };

type Target = PostSource &
	PostOutput & { fb: WebGLFramebuffer; busy: boolean; used: number };

type DogStatic = {
	wire: string | null;
	wireAlt: string | null;
	gmap: string | null;
	displace: string | null;
	frames: number;
	nOffX: number;
	nOffY: number;
	seam: number;
	cmR: number;
	cmS: number;
	emR: number;
	emS: number;
	dStrength: number;
	dOffX: number;
	dOffY: number;
	dScaleX: number;
	dScaleY: number;
	cR: number;
	cG: number;
	cB: number;
	eR: number;
	eG: number;
	eB: number;
	blend: number;
};

type Fields = Record<string, unknown>;

const PROGRAMS: Record<ProgKey, { vs: string; fs: string; tex: string[] }> = {
	copy: { vs: QUAD_VS, fs: COPY_FS, tex: ["u_main"] },
	esc: { vs: QUAD_VS, fs: ESC_FS, tex: ["u_main"] },
	bloomLum: { vs: QUAD_VS, fs: BLOOM_LUM_FS, tex: ["u_main"] },
	kawaseDown: { vs: QUAD_VS, fs: KAWASE_DOWN_FS, tex: ["u_main"] },
	kawaseUp: { vs: QUAD_VS, fs: KAWASE_UP_FS, tex: ["u_main"] },
	bloomMix: { vs: QUAD_VS, fs: BLOOM_MIX_FS, tex: ["u_main", "u_blur"] },
	radialDown: { vs: QUAD_VS, fs: RADIAL_DOWN_FS, tex: ["u_main"] },
	radialMix: { vs: QUAD_VS, fs: RADIAL_MIX_FS, tex: ["u_main", "u_down"] },
	rgbShift: { vs: QUAD_VS, fs: RGB_SHIFT_FS, tex: ["u_main"] },
	vignette: { vs: QUAD_VS, fs: VIGNETTE_FS, tex: ["u_main", "u_noise"] },
	noise: { vs: QUAD_VS, fs: NOISE_FS, tex: [] },
	glitch: { vs: GLITCH_VS, fs: GLITCH_FS, tex: ["u_main", "u_glitch"] },
	dog: {
		vs: DOG_VS,
		fs: DOG_FS,
		tex: ["u_main", "u_displace", "u_gmap", "u_wire"],
	},
	lens: { vs: QUAD_VS, fs: LENS_FS, tex: ["u_main"] },
	band: { vs: QUAD_VS, fs: BAND_FS, tex: ["u_main"] },
	slash: { vs: QUAD_VS, fs: SLASH_FS, tex: ["u_main"] },
};

const KIND_PROGRAMS: Record<PostKind, readonly ProgKey[]> = {
	Exposure_Saturate_ContrastSettings: ["esc"],
	BloomSettings: ["bloomLum", "kawaseDown", "kawaseUp", "bloomMix"],
	RadialBlurSettings: ["radialDown", "radialMix"],
	VignettePlusSettings: ["vignette", "noise"],
	SimpleVignetteSettings: ["vignette"],
	RGBShiftSettings: ["rgbShift"],
	GlitchSettings: ["glitch"],
	GlitchDogSettings: ["dog"],
	LensDistortionSettings: ["lens"],
	LightBandSettings: ["band"],
	DimensionSlashSettings: ["slash"],
};

const DEG = Math.fround(0.017453292);
const CENTI = Math.fround(0.01);
const DECI = Math.fround(0.1);
const MAX_SLASHES = 5;
const MAX_BLOOM_ITERATIONS = 16;
const UNITS = 4;
const STALE_FRAMES = 900;
const MIN_POOL_BYTES = 64 * 1024 * 1024;
const POOL_SCREENS = 6;

function num(v: unknown, d: number): number {
	if (typeof v === "number") return v;
	if (typeof v === "boolean") return v ? 1 : 0;
	if (typeof v === "string") {
		if (v === "NaN") return Number.NaN;
		if (v === "Infinity") return Number.POSITIVE_INFINITY;
		if (v === "-Infinity") return Number.NEGATIVE_INFINITY;
		const n = Number(v);
		return Number.isFinite(n) ? n : d;
	}
	return d;
}

function part(v: unknown, key: string, index: number, d: number): number {
	if (Array.isArray(v)) return num(v[index], d);
	if (v && typeof v === "object") return num((v as Fields)[key], d);
	return d;
}

function vx(v: unknown, d: number): number {
	return part(v, "x", 0, d);
}

function vy(v: unknown, d: number): number {
	return part(v, "y", 1, d);
}

function cr(v: unknown, d: number): number {
	return part(v, "r", 0, d);
}

function cg(v: unknown, d: number): number {
	return part(v, "g", 1, d);
}

function cb(v: unknown, d: number): number {
	return part(v, "b", 2, d);
}

function ca(v: unknown, d: number): number {
	return part(v, "a", 3, d);
}

function flag(v: unknown, d: boolean): boolean {
	if (typeof v === "boolean") return v;
	if (typeof v === "number") return v !== 0;
	if (typeof v === "string") return v !== "0" && v !== "false" && v !== "";
	return d;
}

function pid(v: unknown): string | null {
	if (typeof v === "string") return v || null;
	if (typeof v === "number") return v ? String(v) : null;
	if (v && typeof v === "object") {
		const r = (v as Fields).$;
		if (typeof r === "string") return r && r !== "0" ? r : null;
		if (typeof r === "number") return r ? String(r) : null;
	}
	return null;
}

function mul(a: number, b: number): number {
	return Math.fround(Math.fround(a) * Math.fround(b));
}

function aspectOf(w: number, h: number): number {
	return Math.fround(w / Math.max(h, 1));
}

function slashesLive(v: unknown): boolean {
	if (!Array.isArray(v)) return false;
	const n = Math.min(v.length, MAX_SLASHES);
	for (let i = 0; i < n; i++) {
		const e: unknown = v[i];
		if (!e || typeof e !== "object") return false;
		if (num((e as Fields).Strength, 0) > 0) return true;
	}
	return false;
}

function dogStatic(s: Fields): DogStatic {
	return {
		wire: pid(s.AndroidWireNoiseTexArray),
		wireAlt: pid(s.UniversalWireNoiseTexArray),
		gmap: pid(s.glitchMap),
		displace: pid(s.displaceMap),
		frames: num(s.noiseFrameCount, 11),
		nOffX: vx(s.noiseOffset, 0),
		nOffY: vy(s.noiseOffset, 0),
		seam: num(s.seamBlend, 0.02),
		cmR: num(s.centerMaskRadius, 0.1),
		cmS: num(s.centerMaskSmoothness, 1),
		emR: num(s.edgeMaskRadius, 0.8),
		emS: num(s.edgeMaskSmoothness, 1),
		dStrength: mul(num(s.displaceStrength, 1), DECI),
		dOffX: vx(s.displaceMapOffset, 0),
		dOffY: vy(s.displaceMapOffset, 0),
		dScaleX: vx(s.displaceMapScale, 1),
		dScaleY: vy(s.displaceMapScale, 1),
		cR: cr(s.centerColor, 1),
		cG: cg(s.centerColor, 1),
		cB: cb(s.centerColor, 1),
		eR: cr(s.edgeColor, 1),
		eG: cg(s.edgeColor, 1),
		eB: cb(s.edgeColor, 1),
		blend: num(s.colorBlend, 0),
	};
}

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
	const sh = gl.createShader(type);
	if (!sh) throw new Error("post: shader");
	gl.shaderSource(sh, src);
	gl.compileShader(sh);
	if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) {
		const log = gl.getShaderInfoLog(sh);
		gl.deleteShader(sh);
		throw new Error(`post: ${log}`);
	}
	return sh;
}

function activate(gl: WebGL2RenderingContext, p: WebGLProgram) {
	// biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
	gl.useProgram(p);
}

export class PostChain {
	private readonly gl: WebGL2RenderingContext;
	private readonly progs = new Map<ProgKey, Prog>();
	private readonly ready = new Set<string>();
	private readonly pool: Target[] = [];
	private readonly splits = new Map<string, boolean>();
	private readonly dogs = new Map<string, DogStatic>();
	private readonly counts = new Map<string, number>();
	private readonly ids = new Map<string, string[]>();
	private readonly act: PostStep[] = [];
	private readonly actIds: string[] = [];
	private readonly slashPos = new Float32Array(MAX_SLASHES * 4);
	private readonly slashNormal = new Float32Array(MAX_SLASHES * 4);
	private readonly slashOffset = new Float32Array(MAX_SLASHES * 4);
	private readonly slashStrength = new Float32Array(MAX_SLASHES * 4);
	private readonly vao: WebGLVertexArrayObject;
	private readonly quad: WebGLBuffer;
	private readonly linClamp: WebGLSampler;
	private readonly linRepeat: WebGLSampler;
	private readonly nearMirror: WebGLSampler;
	private readonly nearRepeat: WebGLSampler;
	private readonly gray: WebGLTexture;
	private readonly blackArray: WebGLTexture;
	private readonly maxSize: number;
	private frame = 0;
	private time = 0;
	private disposed = false;

	constructor(gl: WebGL2RenderingContext) {
		this.gl = gl;
		this.maxSize = Math.max(
			1,
			Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096,
		);
		const prevVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
		const prevBuffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
		const prevTex = gl.getParameter(gl.TEXTURE_BINDING_2D);
		const prevArray = gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY);
		const vao = gl.createVertexArray();
		const quad = gl.createBuffer();
		if (!vao || !quad) throw new Error("post: buffers");
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, quad);
		gl.bufferData(
			gl.ARRAY_BUFFER,
			new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
			gl.STATIC_DRAW,
		);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		gl.bindVertexArray(prevVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, prevBuffer);
		this.vao = vao;
		this.quad = quad;
		this.linClamp = this.sampler(gl.LINEAR, gl.CLAMP_TO_EDGE);
		this.linRepeat = this.sampler(gl.LINEAR, gl.REPEAT);
		this.nearMirror = this.sampler(gl.NEAREST, gl.MIRRORED_REPEAT);
		this.nearRepeat = this.sampler(gl.NEAREST, gl.REPEAT);
		const flipY = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
		const premul = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		const gray = gl.createTexture();
		const blackArray = gl.createTexture();
		if (!gray || !blackArray) throw new Error("post: textures");
		gl.bindTexture(gl.TEXTURE_2D, gray);
		gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1, 1);
		gl.texSubImage2D(
			gl.TEXTURE_2D,
			0,
			0,
			0,
			1,
			1,
			gl.RGBA,
			gl.UNSIGNED_BYTE,
			new Uint8Array([128, 128, 128, 255]),
		);
		gl.bindTexture(gl.TEXTURE_2D, prevTex);
		gl.bindTexture(gl.TEXTURE_2D_ARRAY, blackArray);
		gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, 1, 1, 1);
		gl.texSubImage3D(
			gl.TEXTURE_2D_ARRAY,
			0,
			0,
			0,
			0,
			1,
			1,
			1,
			gl.RGBA,
			gl.UNSIGNED_BYTE,
			new Uint8Array([0, 0, 0, 255]),
		);
		gl.bindTexture(gl.TEXTURE_2D_ARRAY, prevArray);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premul);
		this.gray = gray;
		this.blackArray = blackArray;
	}

	reset(): void {
		this.splits.clear();
		this.dogs.clear();
	}

	run(steps: PostStep[], src: PostSource, dst: PostOutput, env: PostEnv): void {
		const gl = this.gl;
		if (this.disposed || gl.isContextLost()) return;
		this.frame++;
		this.time = env.time;
		const dither = gl.isEnabled(gl.DITHER);
		gl.disable(gl.BLEND);
		gl.disable(gl.SCISSOR_TEST);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.STENCIL_TEST);
		gl.disable(gl.CULL_FACE);
		gl.disable(gl.DITHER);
		gl.colorMask(true, true, true, true);
		gl.bindVertexArray(this.vao);
		try {
			this.chain(steps, src, dst, env);
		} finally {
			for (let u = 0; u < UNITS; u++) {
				gl.activeTexture(gl.TEXTURE0 + u);
				gl.bindTexture(gl.TEXTURE_2D, null);
				gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
				gl.bindSampler(u, null);
			}
			gl.activeTexture(gl.TEXTURE0);
			gl.bindVertexArray(null);
			if (dither) gl.enable(gl.DITHER);
			gl.enable(gl.BLEND);
			gl.blendEquation(gl.FUNC_ADD);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
			gl.viewport(dst.x, dst.y, dst.w, dst.h);
			this.release(null);
			this.evict(src);
		}
	}

	private chain(
		steps: PostStep[],
		src: PostSource,
		dst: PostOutput,
		env: PostEnv,
	) {
		this.counts.clear();
		this.act.length = 0;
		this.actIds.length = 0;
		for (const step of steps) {
			const list = KIND_PROGRAMS[step.kind];
			if (!list || !step.s) continue;
			const id = this.idFor(step);
			if (!this.ready.has(step.kind)) {
				for (const key of list) this.prog(key);
				this.ready.add(step.kind);
			}
			this.capture(step, id);
			if (this.active(step)) {
				this.act.push(step);
				this.actIds.push(id);
			}
		}
		const n = this.act.length;
		if (n === 0) {
			this.copy(src, dst);
		} else {
			let cur: PostSource = src;
			let held: Target | null = null;
			for (let i = 0; i < n; i++) {
				const step = this.act[i];
				const id = this.actIds[i];
				if (!step || id === undefined) continue;
				if (i === n - 1) {
					this.render(step, id, cur, dst, env);
					break;
				}
				const out = this.acquire(src.w, src.h);
				this.render(step, id, cur, out, env);
				if (held) this.release(held);
				held = out;
				cur = out;
			}
			if (held) this.release(held);
		}
	}

	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		const gl = this.gl;
		for (const p of this.progs.values()) gl.deleteProgram(p.p);
		this.progs.clear();
		this.ready.clear();
		for (const t of this.pool) {
			gl.deleteFramebuffer(t.fb);
			gl.deleteTexture(t.tex);
		}
		this.pool.length = 0;
		gl.deleteVertexArray(this.vao);
		gl.deleteBuffer(this.quad);
		gl.deleteSampler(this.linClamp);
		gl.deleteSampler(this.linRepeat);
		gl.deleteSampler(this.nearMirror);
		gl.deleteSampler(this.nearRepeat);
		gl.deleteTexture(this.gray);
		gl.deleteTexture(this.blackArray);
		this.reset();
	}

	private sampler(filter: number, wrap: number): WebGLSampler {
		const gl = this.gl;
		const s = gl.createSampler();
		if (!s) throw new Error("post: sampler");
		gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, filter);
		gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, filter);
		gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, wrap);
		gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, wrap);
		gl.samplerParameteri(s, gl.TEXTURE_WRAP_R, wrap);
		return s;
	}

	private prog(key: ProgKey): Prog {
		const have = this.progs.get(key);
		if (have) return have;
		const gl = this.gl;
		const def = PROGRAMS[key];
		const vs = compile(gl, gl.VERTEX_SHADER, def.vs);
		const fs = compile(gl, gl.FRAGMENT_SHADER, def.fs);
		const p = gl.createProgram();
		if (!p) throw new Error("post: program");
		gl.attachShader(p, vs);
		gl.attachShader(p, fs);
		gl.bindAttribLocation(p, 0, "a_corner");
		gl.linkProgram(p);
		gl.deleteShader(vs);
		gl.deleteShader(fs);
		if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
			const log = gl.getProgramInfoLog(p);
			gl.deleteProgram(p);
			throw new Error(`post: ${key}: ${log}`);
		}
		const prog: Prog = { p, loc: new Map() };
		activate(gl, p);
		def.tex.forEach((name, i) => {
			gl.uniform1i(gl.getUniformLocation(p, name), i);
		});
		this.progs.set(key, prog);
		return prog;
	}

	private use(key: ProgKey): Prog {
		const p = this.prog(key);
		activate(this.gl, p.p);
		return p;
	}

	private loc(p: Prog, name: string): WebGLUniformLocation | null {
		let l = p.loc.get(name);
		if (l === undefined) {
			l = this.gl.getUniformLocation(p.p, name);
			p.loc.set(name, l);
		}
		return l;
	}

	private f1(p: Prog, name: string, x: number) {
		this.gl.uniform1f(this.loc(p, name), x);
	}

	private f2(p: Prog, name: string, x: number, y: number) {
		this.gl.uniform2f(this.loc(p, name), x, y);
	}

	private f3(p: Prog, name: string, x: number, y: number, z: number) {
		this.gl.uniform3f(this.loc(p, name), x, y, z);
	}

	private f4(
		p: Prog,
		name: string,
		x: number,
		y: number,
		z: number,
		w: number,
	) {
		this.gl.uniform4f(this.loc(p, name), x, y, z, w);
	}

	private i1(p: Prog, name: string, x: number) {
		this.gl.uniform1i(this.loc(p, name), x);
	}

	private timeVec(p: Prog) {
		const t = this.time;
		this.f4(p, "u_time", t / 20, t, t * 2, t * 3);
	}

	private bind(unit: number, tex: WebGLTexture, sampler: WebGLSampler) {
		const gl = this.gl;
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.bindSampler(unit, sampler);
	}

	private bindArray(unit: number, tex: WebGLTexture, sampler: WebGLSampler) {
		const gl = this.gl;
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
		gl.bindSampler(unit, sampler);
	}

	private draw(out: PostOutput) {
		const gl = this.gl;
		gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb);
		gl.viewport(out.x, out.y, out.w, out.h);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	}

	private flat(env: PostEnv, v: unknown): PostTexture | null {
		const id = pid(v);
		if (!id) return null;
		const t = env.texture(id);
		return t && !t.array ? t : null;
	}

	private layered(env: PostEnv, id: string | null): PostTexture | null {
		if (!id) return null;
		const t = env.texture(id);
		return t?.array ? t : null;
	}

	private scaled(rate: number, n: number): number {
		const v = Math.fround(Math.fround(rate) * n);
		const i = Number.isFinite(v) ? Math.trunc(v) : 0;
		return Math.min(Math.max(i, 1), this.maxSize);
	}

	private acquire(w: number, h: number): Target {
		const cw = Math.min(Math.max(w | 0, 1), this.maxSize);
		const ch = Math.min(Math.max(h | 0, 1), this.maxSize);
		for (const t of this.pool) {
			if (!t.busy && t.w === cw && t.h === ch) {
				t.busy = true;
				t.used = this.frame;
				return t;
			}
		}
		const gl = this.gl;
		const tex = gl.createTexture();
		const fb = gl.createFramebuffer();
		if (!tex || !fb) throw new Error("post: target");
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, cw, ch);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
		gl.framebufferTexture2D(
			gl.FRAMEBUFFER,
			gl.COLOR_ATTACHMENT0,
			gl.TEXTURE_2D,
			tex,
			0,
		);
		const t: Target = {
			tex,
			fb,
			x: 0,
			y: 0,
			w: cw,
			h: ch,
			busy: true,
			used: this.frame,
		};
		this.pool.push(t);
		return t;
	}

	private release(t: Target | null) {
		if (t) {
			t.busy = false;
			return;
		}
		for (const p of this.pool) p.busy = false;
	}

	private evict(src: PostSource) {
		const budget = Math.max(MIN_POOL_BYTES, src.w * src.h * 4 * POOL_SCREENS);
		let bytes = 0;
		for (let i = this.pool.length - 1; i >= 0; i--) {
			const t = this.pool[i];
			if (!t) continue;
			if (!t.busy && this.frame - t.used > STALE_FRAMES) this.drop(i);
			else bytes += t.w * t.h * 4;
		}
		while (bytes > budget) {
			let oldest = -1;
			for (let i = 0; i < this.pool.length; i++) {
				const t = this.pool[i];
				const o = oldest >= 0 ? this.pool[oldest] : undefined;
				if (t && !t.busy && (!o || t.used < o.used)) oldest = i;
			}
			const t = this.pool[oldest];
			if (!t) break;
			bytes -= t.w * t.h * 4;
			this.drop(oldest);
		}
	}

	private drop(i: number) {
		const t = this.pool[i];
		if (!t) return;
		this.gl.deleteFramebuffer(t.fb);
		this.gl.deleteTexture(t.tex);
		this.pool.splice(i, 1);
	}

	private idFor(step: PostStep): string {
		const n = this.counts.get(step.kind) ?? 0;
		this.counts.set(step.kind, n + 1);
		if (typeof step.id === "string") return step.id;
		let list = this.ids.get(step.kind);
		if (!list) {
			list = [];
			this.ids.set(step.kind, list);
		}
		let id = list[n];
		if (id === undefined) {
			id = `${step.kind}#${n}`;
			list[n] = id;
		}
		return id;
	}

	private capture(step: PostStep, id: string) {
		if (step.kind === "GlitchSettings") {
			if (!this.splits.has(id)) {
				this.splits.set(id, flag(step.s.rgbChannelOffset, true));
			}
		} else if (step.kind === "GlitchDogSettings") {
			if (!this.dogs.has(id)) this.dogs.set(id, dogStatic(step.s));
		}
	}

	private active(step: PostStep): boolean {
		const s = step.s;
		if (!flag(s.enabled, true)) return false;
		switch (step.kind) {
			case "BloomSettings":
				return mul(num(s.radius, 0), num(s.brightness, 0)) > 0;
			case "RadialBlurSettings":
			case "RGBShiftSettings":
				return num(s.radius, 0) < 6.5;
			case "GlitchSettings":
				return num(s.glitchRange, 0) > 0;
			case "LensDistortionSettings":
				return num(s.size, 191) > 0;
			case "LightBandSettings":
				return num(s.bandWidth, 0) > 0 && num(s.bandBrightness, 0) > 0;
			case "DimensionSlashSettings":
				return slashesLive(s.Slashes);
			default:
				return true;
		}
	}

	private render(
		step: PostStep,
		id: string,
		src: PostSource,
		out: PostOutput,
		env: PostEnv,
	) {
		const s = step.s;
		switch (step.kind) {
			case "Exposure_Saturate_ContrastSettings":
				return this.esc(s, src, out);
			case "BloomSettings":
				return this.bloom(s, src, out);
			case "RadialBlurSettings":
				return this.radial(s, src, out);
			case "VignettePlusSettings":
				return this.vignette(s, src, out, true);
			case "SimpleVignetteSettings":
				return this.vignette(s, src, out, false);
			case "RGBShiftSettings":
				return this.rgbShift(s, src, out);
			case "GlitchSettings":
				return this.glitch(s, id, src, out, env);
			case "GlitchDogSettings":
				return this.dog(s, id, src, out, env);
			case "LensDistortionSettings":
				return this.lens(s, src, out);
			case "LightBandSettings":
				return this.band(s, src, out);
			case "DimensionSlashSettings":
				return this.slash(s, src, out);
			default:
				return this.copy(src, out);
		}
	}

	private copy(src: PostSource, out: PostOutput) {
		this.use("copy");
		this.bind(0, src.tex, this.linClamp);
		this.draw(out);
	}

	private esc(s: Fields, src: PostSource, out: PostOutput) {
		const p = this.use("esc");
		this.f1(p, "u_bright", num(s.brightness, 1));
		this.f1(p, "u_sat", num(s.saturation, 1));
		this.f1(p, "u_contrast", num(s.contrast, 1));
		const avg = s.averageColor;
		this.f3(p, "u_avg", cr(avg, 0.5), cg(avg, 0.5), cb(avg, 0.5));
		this.bind(0, src.tex, this.linClamp);
		this.draw(out);
	}

	private bloom(s: Fields, src: PostSource, out: PostOutput) {
		const radius = num(s.radius, 0);
		const rate = num(s.sampleRate, 1);
		const iterations = Math.min(
			Math.trunc(num(s.iteration, 0)) || 0,
			MAX_BLOOM_ITERATIONS,
		);
		const lum = this.acquire(
			this.scaled(rate, src.w),
			this.scaled(rate, src.h),
		);
		let p = this.use("bloomLum");
		this.f1(p, "u_threshold", num(s.threshold, 0));
		this.bind(0, src.tex, this.linClamp);
		this.draw(lum);
		let prev = lum;
		let w = lum.w;
		let h = lum.h;
		if (iterations > 0) {
			p = this.use("kawaseDown");
			this.f1(p, "u_radius", radius);
			for (let i = 0; i < iterations; i++) {
				const rt = this.acquire(w, h);
				this.f2(p, "u_texel", 1 / prev.w, 1 / prev.h);
				this.bind(0, prev.tex, this.linClamp);
				this.draw(rt);
				this.release(prev);
				prev = rt;
				w = Math.max((w / 2) | 0, 4);
				h = Math.max((h / 2) | 0, 4);
			}
		}
		if (iterations >= 2) {
			p = this.use("kawaseUp");
			this.f1(p, "u_radius", radius);
			let w2 = w * 2;
			let h2 = h * 2;
			for (let i = 0; i < iterations - 1; i++) {
				w2 *= 2;
				h2 *= 2;
				const rt = this.acquire(w2, h2);
				this.f2(p, "u_texel", 1 / prev.w, 1 / prev.h);
				this.bind(0, prev.tex, this.linClamp);
				this.draw(rt);
				this.release(prev);
				prev = rt;
			}
		}
		p = this.use("bloomMix");
		const brightness = num(s.brightness, 0);
		const color = s.bloomColor;
		this.f1(p, "u_intensity", num(s.intensity, 1));
		this.f4(
			p,
			"u_color",
			mul(cr(color, 1), brightness),
			mul(cg(color, 1), brightness),
			mul(cb(color, 1), brightness),
			mul(ca(color, 1), brightness),
		);
		this.bind(0, src.tex, this.linClamp);
		this.bind(1, prev.tex, this.linClamp);
		this.draw(out);
		this.release(prev);
	}

	private radial(s: Fields, src: PostSource, out: PostOutput) {
		const rate = num(s.sampleRate, 0.1);
		const down = this.acquire(
			this.scaled(rate, src.w),
			this.scaled(rate, src.h),
		);
		const radius = num(s.radius, 0);
		const cx = vx(s.center, 0.5);
		const cy = vy(s.center, 0.5);
		let p = this.use("radialDown");
		this.f1(p, "u_radius", radius);
		this.f1(p, "u_deform", num(s.deform, 0));
		this.f2(p, "u_center", cx, cy);
		this.i1(p, "u_count", Math.trunc(num(s.sampleCount, 10)) || 0);
		this.bind(0, src.tex, this.linClamp);
		this.draw(down);
		p = this.use("radialMix");
		this.f1(p, "u_radius", radius);
		this.f2(p, "u_center", cx, cy);
		this.bind(0, src.tex, this.linClamp);
		this.bind(1, down.tex, this.linClamp);
		this.draw(out);
		this.release(down);
	}

	private rgbShift(s: Fields, src: PostSource, out: PostOutput) {
		const p = this.use("rgbShift");
		this.f1(p, "u_deform", num(s.screenDeform, 0));
		this.f1(p, "u_radius", num(s.radius, 0));
		this.f2(p, "u_center", vx(s.center, 0.5), vy(s.center, 0.5));
		this.bind(0, src.tex, this.linClamp);
		this.draw(out);
	}

	private vignette(s: Fields, src: PostSource, out: PostOutput, plus: boolean) {
		const bright = plus ? num(s.noiseBrightness, 0) : 0;
		let noise: Target | null = null;
		if (plus && bright > 0) {
			const rate = num(s.noiseSampleRate, 0.5);
			noise = this.acquire(this.scaled(rate, src.w), this.scaled(rate, src.h));
			const q = this.use("noise");
			const t = this.time;
			this.f4(
				q,
				"u_sinTime",
				Math.sin(t / 8),
				Math.sin(t / 4),
				Math.sin(t / 2),
				Math.sin(t),
			);
			this.f1(q, "u_bright", bright);
			this.f1(q, "u_sat", num(s.noiseSaturation, 1));
			this.draw(noise);
		}
		const p = this.use("vignette");
		this.f2(p, "u_center", vx(s.center, 0.5), vy(s.center, 0.5));
		this.f1(p, "u_smooth", num(s.smoothness, 0));
		this.f1(p, "u_radius", num(s.radius, 0));
		this.f1(p, "u_dark", num(s.darkness, 1));
		this.f1(p, "u_line", num(s.lineOpacity, 0.05));
		this.f1(p, "u_noiseOn", noise ? 1 : 0);
		this.bind(0, src.tex, this.linClamp);
		this.bind(1, noise ? noise.tex : this.gray, this.linClamp);
		this.draw(out);
		if (noise) this.release(noise);
	}

	private glitch(
		s: Fields,
		id: string,
		src: PostSource,
		out: PostOutput,
		env: PostEnv,
	) {
		const p = this.use("glitch");
		this.timeVec(p);
		this.f1(p, "u_cosT", Math.cos(this.time));
		const a = s.layer1Strength;
		const b = s.layer2Strength;
		const c = s.layer3Strength;
		this.f2(p, "u_str1", vx(a, 1), vy(a, 1));
		this.f2(p, "u_str2", vx(b, 1), vy(b, 1));
		this.f2(p, "u_str3", vx(c, 1), vy(c, 1));
		this.f3(
			p,
			"u_speed",
			num(s.layer1Speed, 1),
			num(s.layer2Speed, 1),
			num(s.layer3Speed, 1),
		);
		this.f1(p, "u_range", num(s.glitchRange, 0));
		this.f1(p, "u_split", (this.splits.get(id) ?? true) ? 1 : 0);
		const tex = this.flat(env, s.glitchTex);
		this.bind(0, src.tex, this.linClamp);
		this.bind(1, tex ? tex.tex : this.gray, this.nearMirror);
		this.draw(out);
	}

	private dog(
		s: Fields,
		id: string,
		src: PostSource,
		out: PostOutput,
		env: PostEnv,
	) {
		let st = this.dogs.get(id);
		if (!st) {
			st = dogStatic(s);
			this.dogs.set(id, st);
		}
		const p = this.use("dog");
		this.timeVec(p);
		this.f1(p, "u_aspect", aspectOf(src.w, src.h));
		this.f1(p, "u_scale", num(s.scale, 1));
		this.f1(p, "u_gmBright", num(s.glitchMapBrightness, 1));
		this.f1(p, "u_gmContrast", num(s.glitchMapContrast, 1));
		this.f2(
			p,
			"u_gmOffset",
			vx(s.glitchMapOffset, 0),
			vy(s.glitchMapOffset, 0),
		);
		this.f2(p, "u_gmScale", vx(s.glitchMapScale, 1), vy(s.glitchMapScale, 1));
		this.f1(p, "u_nMove", num(s.noiseMoveSpeed, 1));
		this.f1(p, "u_nEvolve", num(s.noiseEvolveSpeed, 1));
		this.f1(p, "u_dSpeed", num(s.displaceSpeed, 1));
		this.f2(p, "u_nScale", vx(s.noiseScale, 1), vy(s.noiseScale, 1));
		this.f1(p, "u_frames", st.frames);
		this.f2(p, "u_nOffset", st.nOffX, st.nOffY);
		this.f1(p, "u_seam", st.seam);
		this.f1(p, "u_cmR", st.cmR);
		this.f1(p, "u_cmS", st.cmS);
		this.f1(p, "u_emR", st.emR);
		this.f1(p, "u_emS", st.emS);
		this.f1(p, "u_dStrength", st.dStrength);
		this.f2(p, "u_dOffset", st.dOffX, st.dOffY);
		this.f2(p, "u_dScale", st.dScaleX, st.dScaleY);
		this.f3(p, "u_cColor", st.cR, st.cG, st.cB);
		this.f3(p, "u_eColor", st.eR, st.eG, st.eB);
		this.f1(p, "u_blend", st.blend);
		const wire = this.layered(env, st.wire) ?? this.layered(env, st.wireAlt);
		const displace = st.displace ? env.texture(st.displace) : null;
		const gmap = st.gmap ? env.texture(st.gmap) : null;
		this.f2(p, "u_wireTexel", wire ? 1 / wire.w : 1, wire ? 1 / wire.h : 1);
		this.bind(0, src.tex, this.linClamp);
		this.bind(
			1,
			displace && !displace.array ? displace.tex : this.gray,
			this.linClamp,
		);
		this.bind(2, gmap && !gmap.array ? gmap.tex : this.gray, this.nearRepeat);
		this.bindArray(3, wire ? wire.tex : this.blackArray, this.linRepeat);
		this.draw(out);
	}

	private lens(s: Fields, src: PostSource, out: PostOutput) {
		const p = this.use("lens");
		this.f2(p, "u_center", vx(s.center, 0.5), vy(s.center, 0.5));
		this.f1(p, "u_size", mul(num(s.size, 191), CENTI));
		this.f1(p, "u_conv", mul(num(s.convergence, 30), CENTI));
		this.f1(p, "u_edge", num(s.edgeSmoothness, 0));
		this.f1(
			p,
			"u_aspect",
			flag(s.useScreenAspect, true)
				? aspectOf(src.w, src.h)
				: num(s.manualAspect, 1),
		);
		this.bind(0, src.tex, this.linClamp);
		this.draw(out);
	}

	private band(s: Fields, src: PostSource, out: PostOutput) {
		const p = this.use("band");
		const dir = mul(num(s.bandDir, 0), DEG);
		const aspect = aspectOf(src.w, src.h);
		this.f2(p, "u_pos", vx(s.bandPos, 0), vy(s.bandPos, 0));
		this.f2(p, "u_normal", mul(-Math.sin(dir), aspect), Math.cos(dir));
		this.f1(p, "u_width", num(s.bandWidth, 0));
		this.f1(p, "u_smooth", num(s.bandSmoothness, 0));
		this.f1(p, "u_bright", num(s.bandBrightness, 0));
		this.bind(0, src.tex, this.linClamp);
		this.draw(out);
	}

	private slash(s: Fields, src: PostSource, out: PostOutput) {
		const gl = this.gl;
		const p = this.use("slash");
		const aspect = Math.max(aspectOf(src.w, src.h), 1e-5);
		const list = Array.isArray(s.Slashes) ? (s.Slashes as unknown[]) : [];
		const n = Math.min(list.length, MAX_SLASHES);
		this.slashPos.fill(0);
		this.slashNormal.fill(0);
		this.slashOffset.fill(0);
		this.slashStrength.fill(0);
		let count = 0;
		for (let i = 0; i < n; i++) {
			const e = list[i];
			if (!e || typeof e !== "object") continue;
			const f = e as Fields;
			const strength = num(f.Strength, 0);
			if (strength <= 0) continue;
			const a = mul(num(f.LineDirection, 0), DEG);
			const b = Math.fround(a + mul(num(f.Direction, 0), DEG));
			const k = mul(strength, CENTI);
			const o = count * 4;
			this.slashPos[o] = vx(f.Position, 0);
			this.slashPos[o + 1] = vy(f.Position, 0);
			this.slashNormal[o] = mul(Math.sin(a), aspect);
			this.slashNormal[o + 1] = Math.cos(a);
			this.slashOffset[o] = mul(Math.fround(Math.cos(b) / aspect), k);
			this.slashOffset[o + 1] = mul(-Math.sin(b), k);
			this.slashStrength[o] = k;
			count++;
		}
		if (count > 0) {
			gl.uniform4fv(this.loc(p, "u_pos"), this.slashPos);
			gl.uniform4fv(this.loc(p, "u_normal"), this.slashNormal);
			gl.uniform4fv(this.loc(p, "u_offset"), this.slashOffset);
			gl.uniform4fv(this.loc(p, "u_strength"), this.slashStrength);
			this.i1(p, "u_count", count);
			const c = s.SlashColor;
			this.f4(p, "u_light", cr(c, 1), cg(c, 1), cb(c, 1), ca(c, 1));
			this.f1(p, "u_lightStrength", num(s.SlashLightStrength, 0));
			this.f1(p, "u_falloff", num(s.SlashLightFalloff, 0));
		}
		this.bind(0, src.tex, this.linClamp);
		this.draw(out);
	}
}
