import type { NoteInfo } from "../chart";
import type { FxSource, FxTarget, SceneFx } from "../gl";
import {
	fetchMod,
	type ImageAsset,
	type LoadedAsset,
	loadAssets,
	loadFont,
	ModData,
	num,
	pidOf,
	scopeFirstPlay,
} from "./data";
import { modLoader } from "./mods";
import { PostChain, type PostStep } from "./post";
import type {
	AudioPlan,
	FirstPlaySource,
	Lang,
	ModObject,
	PlayEntry,
} from "./types";

export type { AudioPlan, NoteInfo, PostStep };
export { ModData };

export type Blend = "alpha" | "premul" | "add" | "screen" | "multiply" | "none";

export type FxTexture = {
	tex: WebGLTexture;
	w: number;
	h: number;
	layers: number;
	array: boolean;
};

export type Rgba = [number, number, number, number];

export type FxSprite = {
	tex: FxTexture;
	uv: [number, number, number, number];
	size: [number, number];
	pivot: [number, number];
	ppu: number;
};

export type RectOptions = {
	x: number;
	y: number;
	w: number;
	h: number;
	rot?: number;
	pivot?: [number, number];
	color?: Rgba;
	tex?: FxTexture | null;
	uv?: [number, number, number, number];
	layer?: number;
	blend?: Blend;
};

export type TextOptions = {
	text: string;
	px: number;
	font?: string;
	weight?: number;
	color?: Rgba;
	align?: "left" | "center" | "right";
	maxWidth?: number;
	lineHeight?: number;
};

export interface FxContext {
	readonly gl: WebGL2RenderingContext;
	readonly w: number;
	readonly h: number;
	readonly time: number;
	readonly world: { halfW: number; halfH: number };
	texture(pid: string): FxTexture | null;
	sprite(pid: string): FxSprite | null;
	sound(pid: string): AudioBuffer | null;
	font(pid: string): string | null;
	program(key: string, fs: string, vs?: string): WebGLProgram;
	quad(): void;
	rect(o: RectOptions): void;
	text(o: TextOptions): FxTexture;
	blend(mode: Blend): void;
	rng(seed: number): () => number;
	bind(): void;
}

export type FxFrame = {
	backdrop: number;
	caption: number;
	notes: number;
	post: PostStep[];
};

export type SkinBox = [number, number, number, number];

export type SkinSprite = {
	tex: FxTexture;
	uv: SkinBox;
	box: SkinBox;
};

export type SkinPair = [SkinSprite, SkinSprite];

export type SkinNotes = {
	tap: SkinPair;
	drag: SkinPair;
	flick: SkinPair;
	head: SkinPair;
	body: SkinPair;
	stretch: number;
};

export type SkinHit = {
	tex: FxTexture;
	frames: number;
	fps: number;
	box: SkinBox;
	color: Rgba;
};

export type NoteSkin = {
	unit: number;
	notes: SkinNotes | null;
	hit: SkinHit | null;
};

export type ModEnv = { play: PlayEntry; level: string; lang: Lang };

export interface FxMod {
	setup?(ctx: FxContext): void;
	frame(t: number, out: FxFrame, ctx: FxContext): void;
	under?(ctx: FxContext, t: number): void;
	over?(ctx: FxContext, t: number): void;
	top?(ctx: FxContext, t: number): void;
	audio?(): AudioPlan;
	skin?(): NoteSkin | null;
	drop?(note: NoteInfo): boolean;
	needs?(): string[];
	dispose?(ctx: FxContext): void;
}

export type ModFactory = (data: ModData, env: ModEnv) => FxMod;

export const WORLD = { halfW: (5 * 16) / 9, halfH: 5 } as const;

export function worldSize(ctx: FxContext, tex: FxTexture): [number, number] {
	const k = (2 * ctx.world.halfH) / Math.max(1, ctx.h);
	return [tex.w * k, tex.h * k];
}

export type FirstPlayBundle = {
	source: FirstPlaySource;
	env: ModEnv;
	mods: { name: string; data: ModData; factory: ModFactory }[];
	assets: Map<string, LoadedAsset>;
};

const idle: ModFactory = () => ({ frame() {} });

async function factoryFor(name: string): Promise<ModFactory> {
	const load = modLoader(name);
	return (load ? await load() : null) ?? idle;
}

function pageLang(): Lang {
	const lang =
		typeof document === "undefined" ? "" : document.documentElement.lang;
	if (lang.startsWith("zh")) return "zh";
	if (lang.startsWith("ja")) return "ja";
	return "en";
}

function spriteTexture(data: ModData, pid: string): string | null {
	return pidOf(field(data.obj(pid)?.data?.m_RD, "texture"));
}

export function releaseFirstPlay() {
	scopeFirstPlay("");
}

export async function loadFirstPlay(
	source: FirstPlaySource,
	audio: BaseAudioContext,
): Promise<FirstPlayBundle> {
	scopeFirstPlay(`${source.base}${source.play.id}`);
	const refs = source.mods;
	const [datas, factories] = await Promise.all([
		Promise.all(refs.map((m) => fetchMod(source.base, m))),
		Promise.all(refs.map((m) => factoryFor(m.name))),
	]);
	const env: ModEnv = {
		play: source.play,
		level: source.level ?? source.play.levels[0] ?? "",
		lang: source.lang ?? pageLang(),
	};
	const only = new Set<string>();
	datas.forEach((data, i) => {
		let needs: string[] | undefined;
		try {
			needs = factories[i]?.(data, env).needs?.();
		} catch {
			needs = undefined;
		}
		if (!needs) {
			for (const pid of data.assetPids()) only.add(pid);
			return;
		}
		for (const pid of needs) {
			only.add(pid);
			const tex =
				data.obj(pid)?.type === "Sprite" ? spriteTexture(data, pid) : null;
			if (tex) only.add(tex);
		}
	});
	const assets = await loadAssets(datas, source.base, audio, only);
	return {
		source,
		env,
		mods: refs.map((m, i) => ({
			name: m.name,
			data: datas[i]!,
			factory: factories[i]!,
		})),
		assets,
	};
}

const QUAD_VS = `#version 300 es
layout(location = 0) in vec2 a_corner;
out vec2 v_uv;
void main() {
	v_uv = a_corner * 0.5 + 0.5;
	gl_Position = vec4(a_corner, 0.0, 1.0);
}`;

const COPY_FS = `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_tex;
out vec4 o;
void main() {
	o = texture(u_tex, v_uv);
}`;

const RECT_VS = `#version 300 es
layout(location = 0) in vec2 a_corner;
uniform vec4 u_box;
uniform vec4 u_turn;
uniform vec2 u_world;
uniform vec4 u_uv;
out vec2 v_uv;
void main() {
	vec2 k = a_corner * 0.5 + 0.5;
	vec2 l = (k - u_turn.xy) * u_box.zw;
	vec2 r = vec2(l.x * u_turn.z - l.y * u_turn.w, l.x * u_turn.w + l.y * u_turn.z);
	gl_Position = vec4((u_box.xy + r) / u_world, 0.0, 1.0);
	v_uv = mix(u_uv.xy, u_uv.zw, k);
}`;

function rectFs(array: boolean): string {
	return `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 v_uv;
uniform ${array ? "sampler2DArray" : "sampler2D"} u_tex;
uniform float u_layer;
uniform vec4 u_color;
uniform float u_premul;
out vec4 o;
void main() {
	vec4 t = texture(u_tex, ${array ? "vec3(v_uv, u_layer)" : "v_uv"});
	if (u_premul > 0.5) {
		o = vec4(t.rgb * t.a, t.a) * u_color;
	} else {
		vec4 c = t * u_color;
		o = vec4(c.rgb * c.a, c.a);
	}
}`;
}

type RectProgram = {
	p: WebGLProgram;
	box: WebGLUniformLocation | null;
	turn: WebGLUniformLocation | null;
	world: WebGLUniformLocation | null;
	uv: WebGLUniformLocation | null;
	layer: WebGLUniformLocation | null;
	color: WebGLUniformLocation | null;
	premul: WebGLUniformLocation | null;
};

function compile(
	gl: WebGL2RenderingContext,
	vs: string,
	fs: string,
): WebGLProgram {
	const p = gl.createProgram();
	if (!p) throw new Error("firstplay: program");
	for (const [type, text] of [
		[gl.VERTEX_SHADER, vs],
		[gl.FRAGMENT_SHADER, fs],
	] as const) {
		const s = gl.createShader(type);
		if (!s) throw new Error("firstplay: shader");
		gl.shaderSource(s, text);
		gl.compileShader(s);
		if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
			throw new Error(`firstplay: ${gl.getShaderInfoLog(s)}`);
		}
		gl.attachShader(p, s);
		gl.deleteShader(s);
	}
	gl.bindAttribLocation(p, 0, "a_corner");
	gl.linkProgram(p);
	if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
		throw new Error(`firstplay: ${gl.getProgramInfoLog(p)}`);
	}
	return p;
}

export function applyBlend(gl: WebGL2RenderingContext, mode: Blend) {
	if (mode === "none") {
		gl.disable(gl.BLEND);
		return;
	}
	gl.enable(gl.BLEND);
	gl.blendEquation(gl.FUNC_ADD);
	if (mode === "add") gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
	else if (mode === "screen") {
		gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE, gl.ZERO, gl.ONE);
	} else if (mode === "multiply") {
		gl.blendFuncSeparate(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
	} else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
}

function field(o: unknown, key: string): unknown {
	return o && typeof o === "object"
		? (o as Record<string, unknown>)[key]
		: undefined;
}

export function seeded(seed: number): () => number {
	let s = (Math.floor(Number.isFinite(seed) ? seed : 0) ^ 0x9e3779b9) >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let z = s;
		z = Math.imul(z ^ (z >>> 15), z | 1);
		z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
		return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
	};
}

const LABELS_KEPT = 64;
const TEXT_MAX = 4096;

function cssColor(c: Rgba | undefined): string {
	const [r, g, b, a] = c ?? [1, 1, 1, 1];
	const k = (v: number) => Math.round(Math.min(Math.max(v, 0), 1) * 255);
	return `rgba(${k(r)}, ${k(g)}, ${k(b)}, ${Math.min(Math.max(a, 0), 1)})`;
}

function wrapLines(
	g: CanvasRenderingContext2D,
	text: string,
	max: number,
): string[] {
	const out: string[] = [];
	for (const para of text.split("\n")) {
		if (!Number.isFinite(max) || g.measureText(para).width <= max) {
			out.push(para);
			continue;
		}
		let line = "";
		let lastSpace = -1;
		for (const ch of para) {
			const next = line + ch;
			if (line && g.measureText(next).width > max) {
				if (ch === " ") {
					out.push(line);
					line = "";
					lastSpace = -1;
					continue;
				}
				if (lastSpace > 0) {
					out.push(line.slice(0, lastSpace));
					line = line.slice(lastSpace + 1) + ch;
				} else {
					out.push(line);
					line = ch;
				}
				lastSpace = line.lastIndexOf(" ");
				continue;
			}
			if (ch === " ") lastSpace = line.length;
			line = next;
		}
		out.push(line);
	}
	return out;
}

class Context implements FxContext {
	readonly world = WORLD;
	w = 1;
	h = 1;
	time = 0;
	target: FxTarget | null = null;
	private readonly objects = new Map<string, ModObject>();
	private readonly textures = new Map<string, FxTexture | null>();
	private readonly sprites = new Map<string, FxSprite | null>();
	private readonly programs = new Map<string, WebGLProgram>();
	private readonly labels = new Map<string, FxTexture>();
	private readonly fontJobs = new Set<string>();
	private quadBuf: WebGLBuffer | null = null;
	private quadVao: WebGLVertexArrayObject | null = null;
	private white: FxTexture | null = null;
	private rects: [RectProgram, RectProgram] | null = null;

	constructor(
		readonly gl: WebGL2RenderingContext,
		private readonly bundle: FirstPlayBundle,
	) {
		for (const m of bundle.mods) {
			for (const pid of m.data.pids()) {
				if (!this.objects.has(pid)) {
					const o = m.data.obj(pid);
					if (o) this.objects.set(pid, o);
				}
			}
		}
	}

	init() {
		const gl = this.gl;
		this.quadBuf = gl.createBuffer();
		this.quadVao = gl.createVertexArray();
		gl.bindVertexArray(this.quadVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
		gl.bufferData(
			gl.ARRAY_BUFFER,
			new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
			gl.STATIC_DRAW,
		);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		gl.bindVertexArray(null);
		const tex = gl.createTexture();
		if (tex) {
			gl.bindTexture(gl.TEXTURE_2D, tex);
			gl.texImage2D(
				gl.TEXTURE_2D,
				0,
				gl.RGBA8,
				1,
				1,
				0,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				new Uint8Array([255, 255, 255, 255]),
			);
			this.sampling(gl.TEXTURE_2D);
			this.white = { tex, w: 1, h: 1, layers: 1, array: false };
		}
		this.rects = [this.rectProgram(false), this.rectProgram(true)];
		for (const [pid, a] of this.bundle.assets) {
			if (a.kind === "image") this.texture(pid);
		}
	}

	forget() {
		this.textures.clear();
		this.sprites.clear();
		this.programs.clear();
		this.labels.clear();
		this.quadBuf = null;
		this.quadVao = null;
		this.white = null;
		this.rects = null;
	}

	dispose() {
		const gl = this.gl;
		for (const t of this.textures.values()) if (t) gl.deleteTexture(t.tex);
		for (const t of this.labels.values()) gl.deleteTexture(t.tex);
		for (const p of this.programs.values()) gl.deleteProgram(p);
		if (this.rects) for (const r of this.rects) gl.deleteProgram(r.p);
		if (this.white) gl.deleteTexture(this.white.tex);
		if (this.quadVao) gl.deleteVertexArray(this.quadVao);
		if (this.quadBuf) gl.deleteBuffer(this.quadBuf);
		this.forget();
	}

	private sampling(target: number) {
		const gl = this.gl;
		gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	}

	private rectProgram(array: boolean): RectProgram {
		const gl = this.gl;
		const p = compile(gl, RECT_VS, rectFs(array));
		const at = (n: string) => gl.getUniformLocation(p, n);
		return {
			p,
			box: at("u_box"),
			turn: at("u_turn"),
			world: at("u_world"),
			uv: at("u_uv"),
			layer: at("u_layer"),
			color: at("u_color"),
			premul: at("u_premul"),
		};
	}

	private upload(a: ImageAsset): FxTexture | null {
		const gl = this.gl;
		const tex = gl.createTexture();
		if (!tex) return null;
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !a.flipped);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
		if (a.array) {
			gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
			gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, a.w, a.h, a.layers);
			a.sources.forEach((s, i) => {
				gl.texSubImage3D(
					gl.TEXTURE_2D_ARRAY,
					0,
					0,
					0,
					i,
					a.w,
					a.h,
					1,
					gl.RGBA,
					gl.UNSIGNED_BYTE,
					s,
				);
			});
			this.sampling(gl.TEXTURE_2D_ARRAY);
			gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
		} else {
			const s = a.sources[0];
			gl.bindTexture(gl.TEXTURE_2D, tex);
			if (s) {
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s);
			}
			this.sampling(gl.TEXTURE_2D);
		}
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.pixelStorei(
			gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,
			gl.BROWSER_DEFAULT_WEBGL,
		);
		return { tex, w: a.w, h: a.h, layers: a.layers, array: a.array };
	}

	obj(pid: string | null): ModObject | null {
		return pid ? (this.objects.get(pid) ?? null) : null;
	}

	texture(pid: string): FxTexture | null {
		if (this.textures.has(pid)) return this.textures.get(pid) ?? null;
		const o = this.obj(pid);
		if (o?.type === "Sprite") {
			const inner = pidOf(field(o.data?.m_RD, "texture"));
			return inner && this.obj(inner)?.type !== "Sprite"
				? this.texture(inner)
				: null;
		}
		const a = this.bundle.assets.get(pid);
		const tex = a?.kind === "image" ? this.upload(a) : null;
		this.textures.set(pid, tex);
		return tex;
	}

	sprite(pid: string): FxSprite | null {
		if (this.sprites.has(pid)) return this.sprites.get(pid) ?? null;
		const o = this.obj(pid);
		let out: FxSprite | null = null;
		if (o?.type === "Sprite") {
			const d = o.data;
			const tex = this.texture(pid);
			if (tex) {
				const tr = field(d.m_RD, "textureRect");
				const x = num(field(tr, "x"));
				const y = num(field(tr, "y"));
				const w = num(field(tr, "width"), tex.w);
				const h = num(field(tr, "height"), tex.h);
				const ppu = num(d.m_PixelsToUnits, 100) || 100;
				const rect = d.m_Rect;
				out = {
					tex,
					uv: [x / tex.w, y / tex.h, (x + w) / tex.w, (y + h) / tex.h],
					size: [
						num(field(rect, "width"), w) / ppu,
						num(field(rect, "height"), h) / ppu,
					],
					pivot: [
						num(field(d.m_Pivot, "x"), 0.5),
						num(field(d.m_Pivot, "y"), 0.5),
					],
					ppu,
				};
			}
		}
		this.sprites.set(pid, out);
		return out;
	}

	sound(pid: string): AudioBuffer | null {
		const a = this.bundle.assets.get(pid);
		return a?.kind === "audio" ? a.buffer : null;
	}

	font(pid: string): string | null {
		const a = this.bundle.assets.get(pid);
		if (a?.kind !== "font") return null;
		if (a.family || this.fontJobs.has(pid)) return a.family;
		this.fontJobs.add(pid);
		void loadFont(a.url, a.file).then((loaded) => {
			if (loaded.family) this.bundle.assets.set(pid, loaded);
		});
		return null;
	}

	program(key: string, fs: string, vs: string = QUAD_VS): WebGLProgram {
		const hit = this.programs.get(key);
		if (hit) return hit;
		const p = compile(this.gl, vs, fs);
		this.programs.set(key, p);
		return p;
	}

	quad() {
		const gl = this.gl;
		gl.bindVertexArray(this.quadVao);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		gl.bindVertexArray(null);
	}

	rect(o: RectOptions) {
		const gl = this.gl;
		const tex = o.tex ?? this.white;
		const r = this.rects?.[tex?.array ? 1 : 0];
		if (!r || !tex) return;
		const mode = o.blend ?? "alpha";
		// biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
		gl.useProgram(r.p);
		const rot = ((o.rot ?? 0) * Math.PI) / 180;
		const pivot = o.pivot ?? [0.5, 0.5];
		const uv = o.uv ?? [0, 0, 1, 1];
		const c = o.color ?? [1, 1, 1, 1];
		gl.uniform4f(r.box, o.x, o.y, o.w, o.h);
		gl.uniform4f(r.turn, pivot[0], pivot[1], Math.cos(rot), Math.sin(rot));
		gl.uniform2f(r.world, this.world.halfW, this.world.halfH);
		gl.uniform4f(r.uv, uv[0], uv[1], uv[2], uv[3]);
		gl.uniform1f(r.layer, o.layer ?? 0);
		gl.uniform4f(r.color, c[0], c[1], c[2], c[3]);
		gl.uniform1f(r.premul, mode === "premul" ? 1 : 0);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(tex.array ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, tex.tex);
		applyBlend(gl, mode);
		this.quad();
		applyBlend(gl, "premul");
	}

	text(o: TextOptions): FxTexture {
		const ppu = this.h / (2 * this.world.halfH);
		const key = JSON.stringify([
			o.text,
			o.px,
			o.font ?? "",
			o.weight ?? 400,
			o.color ?? null,
			o.align ?? "left",
			o.maxWidth ?? 0,
			o.lineHeight ?? 0,
			Math.round(ppu * 8) / 8,
		]);
		const hit = this.labels.get(key);
		if (hit) {
			this.labels.delete(key);
			this.labels.set(key, hit);
			return hit;
		}
		const made = this.makeText(o, ppu);
		this.labels.set(key, made);
		while (this.labels.size > LABELS_KEPT) {
			const first = this.labels.keys().next().value;
			if (first === undefined) break;
			const old = this.labels.get(first);
			this.labels.delete(first);
			if (old && old !== this.white) this.gl.deleteTexture(old.tex);
		}
		return made;
	}

	private makeText(o: TextOptions, ppu: number): FxTexture {
		const gl = this.gl;
		const blank: FxTexture = this.white ?? {
			tex: gl.createTexture() as WebGLTexture,
			w: 1,
			h: 1,
			layers: 1,
			array: false,
		};
		if (typeof document === "undefined") return blank;
		const c = document.createElement("canvas");
		const g = c.getContext("2d");
		if (!g) return blank;
		const px = Math.max(1, o.px * ppu);
		const family = o.font
			? `"${o.font}", system-ui, sans-serif`
			: 'system-ui, -apple-system, "Segoe UI", sans-serif';
		const font = `${o.weight ?? 400} ${px}px ${family}`;
		g.font = font;
		const max = o.maxWidth ? o.maxWidth * ppu : Number.POSITIVE_INFINITY;
		const lines = wrapLines(g, o.text, max);
		const lh = px * (o.lineHeight ?? 1.25);
		const pad = Math.ceil(px * 0.25);
		const widest = Math.max(1, ...lines.map((l) => g.measureText(l).width));
		c.width = Math.min(TEXT_MAX, Math.ceil(widest) + pad * 2);
		c.height = Math.min(TEXT_MAX, Math.ceil(lh * lines.length) + pad * 2);
		g.font = font;
		g.textBaseline = "middle";
		g.fillStyle = cssColor(o.color);
		const align = o.align ?? "left";
		g.textAlign = align;
		const x =
			align === "left" ? pad : align === "right" ? c.width - pad : c.width / 2;
		lines.forEach((l, i) => {
			g.fillText(l, x, pad + lh * (i + 0.5));
		});
		const tex = gl.createTexture();
		if (!tex) return blank;
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		this.sampling(gl.TEXTURE_2D);
		return { tex, w: c.width, h: c.height, layers: 1, array: false };
	}

	blend(mode: Blend) {
		applyBlend(this.gl, mode);
	}

	rng(seed: number): () => number {
		return seeded(seed);
	}

	bind() {
		const gl = this.gl;
		const t = this.target;
		gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null);
		if (t) gl.viewport(t.x, t.y, t.w, t.h);
	}

	defaults() {
		const gl = this.gl;
		this.bind();
		gl.bindVertexArray(null);
		gl.disable(gl.SCISSOR_TEST);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.CULL_FACE);
		gl.colorMask(true, true, true, true);
		for (let u = 3; u >= 0; u--) {
			gl.activeTexture(gl.TEXTURE0 + u);
			gl.bindSampler(u, null);
		}
		applyBlend(gl, "premul");
	}

	copy(src: FxSource) {
		const gl = this.gl;
		const p = this.program("core:copy", COPY_FS);
		// biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
		gl.useProgram(p);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, src.tex);
		gl.disable(gl.BLEND);
		this.quad();
		applyBlend(gl, "premul");
	}
}

type Slot = { name: string; mod: FxMod | null };

export class FirstPlayEngine implements SceneFx {
	readonly lead: number;
	readonly black: boolean;
	readonly plans: AudioPlan[];
	readonly out: FxFrame = { backdrop: 1, caption: 1, notes: 1, post: [] };
	private readonly ctx: Context;
	private slots: Slot[] = [];
	private chain: PostChain | null = null;
	private skinned: NoteSkin | null = null;
	private t = 0;
	private disposed = false;

	constructor(
		readonly bundle: FirstPlayBundle,
		private readonly gl: WebGL2RenderingContext,
	) {
		const opts = bundle.source.play.options ?? {};
		this.lead = Math.max(0, num(opts.lead, 0));
		this.black = opts.backdrop === "black";
		this.ctx = new Context(gl, bundle);
		this.build();
		const plans: AudioPlan[] = [];
		for (const s of this.slots) {
			this.call(s, (m) => {
				const plan = m.audio?.();
				if (plan) plans.push(plan);
			});
		}
		this.plans = plans;
	}

	get backdrop(): number {
		return this.out.backdrop;
	}

	get notes(): number {
		return this.out.notes;
	}

	get caption(): number {
		return this.out.caption;
	}

	get context(): FxContext {
		return this.ctx;
	}

	sound(pid: string): AudioBuffer | null {
		return this.ctx.sound(pid);
	}

	skin(): NoteSkin | null {
		return this.skinned;
	}

	drop(): ((note: NoteInfo) => boolean) | null {
		const tests: ((note: NoteInfo) => boolean)[] = [];
		for (const s of this.slots) {
			const mod = s.mod;
			if (mod?.drop) tests.push((note) => mod.drop?.(note) ?? false);
		}
		if (!tests.length) return null;
		return (note) => tests.some((f) => f(note));
	}

	private call(slot: Slot, fn: (m: FxMod) => void) {
		const mod = slot.mod;
		if (!mod) return;
		try {
			fn(mod);
		} catch (err) {
			slot.mod = null;
			console.error("firstplay", slot.name, err);
		}
	}

	private build() {
		const gl = this.gl;
		this.ctx.target = null;
		this.ctx.init();
		try {
			this.chain = new PostChain(gl);
		} catch (err) {
			this.chain = null;
			console.error("firstplay post", err);
		}
		this.slots = this.bundle.mods.map(({ name, data, factory }) => {
			try {
				return { name, mod: factory(data, this.bundle.env) };
			} catch (err) {
				console.error("firstplay", name, err);
				return { name, mod: null };
			}
		});
		for (const s of this.slots) this.call(s, (m) => m.setup?.(this.ctx));
		this.skinned = null;
		for (const s of this.slots) {
			this.call(s, (m) => {
				this.skinned ??= m.skin?.() ?? null;
			});
		}
		this.ctx.defaults();
	}

	frame(t: number, time: number, w: number, h: number) {
		if (this.disposed) return;
		const out = this.out;
		out.backdrop = 1;
		out.caption = 1;
		out.notes = 1;
		out.post.length = 0;
		this.t = t;
		this.ctx.time = time;
		this.ctx.w = Math.max(1, w);
		this.ctx.h = Math.max(1, h);
		for (const s of this.slots) this.call(s, (m) => m.frame(t, out, this.ctx));
		const unit = (v: number) => (Number.isFinite(v) ? Math.max(0, v) : 1);
		out.backdrop = unit(out.backdrop);
		out.caption = unit(out.caption);
		out.notes = unit(out.notes);
	}

	private layer(
		target: FxTarget,
		pick: (m: FxMod) => ((ctx: FxContext, t: number) => void) | undefined,
	) {
		if (this.disposed) return;
		const ctx = this.ctx;
		ctx.target = target;
		ctx.w = target.w;
		ctx.h = target.h;
		ctx.defaults();
		for (const s of this.slots) {
			const mod = s.mod;
			if (!mod || !pick(mod)) continue;
			this.call(s, (m) => pick(m)?.call(m, ctx, this.t));
			ctx.defaults();
		}
	}

	under(target: FxTarget) {
		this.layer(target, (m) => m.under);
	}

	over(target: FxTarget) {
		this.layer(target, (m) => m.over);
	}

	top(target: FxTarget) {
		this.layer(target, (m) => m.top);
	}

	post(src: FxSource, dst: FxTarget) {
		if (this.disposed) return;
		const ctx = this.ctx;
		ctx.target = dst;
		if (this.chain) {
			try {
				this.chain.run(this.out.post, src, dst, {
					time: ctx.time,
					texture: (pid) => ctx.texture(pid),
				});
			} catch (err) {
				console.error("firstplay post", err);
				this.chain = null;
			}
		}
		ctx.defaults();
		if (!this.chain) ctx.copy(src);
	}

	restore() {
		if (this.disposed) return;
		this.ctx.forget();
		this.chain = null;
		this.build();
	}

	dispose() {
		if (this.disposed) return;
		this.disposed = true;
		for (const s of this.slots) this.call(s, (m) => m.dispose?.(this.ctx));
		this.chain?.dispose();
		this.chain = null;
		this.ctx.dispose();
	}
}
