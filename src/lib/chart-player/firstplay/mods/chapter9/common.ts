import { type ModData, num, pidOf } from "../../data";
import type { FxContext, FxFrame, FxTexture } from "../../engine";
import type { PostKind, PostStep } from "../../post";
import type { Director } from "../../track";

export type Fields = Record<string, unknown>;

const KINDS: ReadonlySet<string> = new Set<PostKind>([
	"Exposure_Saturate_ContrastSettings",
	"BloomSettings",
	"RadialBlurSettings",
	"VignettePlusSettings",
	"SimpleVignetteSettings",
	"RGBShiftSettings",
	"GlitchSettings",
	"GlitchDogSettings",
	"LensDistortionSettings",
	"LightBandSettings",
	"DimensionSlashSettings",
]);

const BACKGROUND_ALPHA = 0.8;
const WEB_BACKDROP = 0.38;

export const DIMMED = (1 - BACKGROUND_ALPHA) / WEB_BACKDROP;

export function field(o: unknown, key: string): unknown {
	return o && typeof o === "object" ? (o as Fields)[key] : undefined;
}

export function behaviour(data: ModData, script: string): Fields {
	return data.script(script)?.[1].data ?? {};
}

export function effect(data: ModData, ref: unknown): PostStep | null {
	const id = pidOf(ref);
	const o = data.obj(id);
	if (o?.type !== "MonoBehaviour") return null;
	const kind = String(o.script ?? "")
		.split(".")
		.pop();
	if (!kind || !KINDS.has(kind)) return null;
	return {
		kind: kind as PostKind,
		s: JSON.parse(JSON.stringify(o.data)) as Fields,
		id: `${data.name}:${id}`,
	};
}

export function steps(list: (PostStep | null)[]): PostStep[] {
	return list.filter((s): s is PostStep => s !== null);
}

export function push(out: FxFrame, list: readonly PostStep[]) {
	for (const s of list) out.post.push(s);
}

export class Tracks {
	private readonly cache = new Map<string, Director>();

	constructor(
		private readonly data: ModData,
		private readonly mb: Fields,
	) {}

	get(name: string): Director {
		let d = this.cache.get(name);
		if (!d) {
			d = this.data.director(this.mb[name]);
			this.cache.set(name, d);
		}
		return d;
	}
}

export function color8(v: number): number {
	return Math.round(Math.min(Math.max(v, 0), 1) * 255) / 255;
}

export type Material = {
	floats: Map<string, number>;
	colors: Map<string, [number, number, number, number]>;
	textures: Map<
		string,
		{ pid: string | null; st: [number, number, number, number] }
	>;
};

function pairs(v: unknown): [string, unknown][] {
	if (!Array.isArray(v)) return [];
	const out: [string, unknown][] = [];
	for (const e of v) {
		if (Array.isArray(e)) out.push([String(e[0]), e[1]]);
		else if (e && typeof e === "object") {
			out.push([String(field(e, "first")), field(e, "second")]);
		}
	}
	return out;
}

export function material(data: ModData, ref: unknown): Material {
	const props = data.ref(ref)?.data.m_SavedProperties;
	const floats = new Map<string, number>();
	const colors = new Map<string, [number, number, number, number]>();
	const textures = new Map<
		string,
		{ pid: string | null; st: [number, number, number, number] }
	>();
	for (const [k, v] of pairs(field(props, "m_Floats"))) floats.set(k, num(v));
	for (const [k, v] of pairs(field(props, "m_Colors"))) {
		colors.set(k, [
			num(field(v, "r")),
			num(field(v, "g")),
			num(field(v, "b")),
			num(field(v, "a"), 1),
		]);
	}
	for (const [k, v] of pairs(field(props, "m_TexEnvs"))) {
		const scale = field(v, "m_Scale");
		const offset = field(v, "m_Offset");
		textures.set(k, {
			pid: pidOf(field(v, "m_Texture")),
			st: [
				num(field(scale, "x"), 1),
				num(field(scale, "y"), 1),
				num(field(offset, "x")),
				num(field(offset, "y")),
			],
		});
	}
	return { floats, colors, textures };
}

export function scalerFactor(
	data: ModData,
	canvas: unknown,
	w: number,
	h: number,
): number {
	const go = data.gameObject(pidOf(canvas));
	const scaler = data.component(go, "CanvasScaler")?.[1].data;
	const ref = field(scaler, "m_ReferenceResolution");
	const rw = num(field(ref, "x"), 1920) || 1920;
	const rh = num(field(ref, "y"), 1080) || 1080;
	const match = num(field(scaler, "m_MatchWidthOrHeight"), 0.8);
	const lw = Math.log2(Math.max(w, 1) / rw);
	const lh = Math.log2(Math.max(h, 1) / rh);
	return 2 ** (lw + (lh - lw) * match);
}

export function makeSampler(
	gl: WebGL2RenderingContext,
	wrap: number,
): WebGLSampler | null {
	const s = gl.createSampler();
	if (!s) return null;
	gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, wrap);
	gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, wrap);
	return s;
}

export function bindTexture(
	ctx: FxContext,
	unit: number,
	tex: FxTexture,
	sampler: WebGLSampler | null,
) {
	const gl = ctx.gl;
	gl.activeTexture(gl.TEXTURE0 + unit);
	gl.bindTexture(gl.TEXTURE_2D, tex.tex);
	gl.bindSampler(unit, sampler);
}

export function unbind(ctx: FxContext, units: number) {
	const gl = ctx.gl;
	for (let u = units - 1; u >= 0; u--) {
		gl.activeTexture(gl.TEXTURE0 + u);
		gl.bindTexture(gl.TEXTURE_2D, null);
		gl.bindSampler(u, null);
	}
}

export function wrap2(v: number): number {
	const m = v % 2;
	return m < 0 ? m + 2 : m;
}

export function uniforms<const K extends string>(
	gl: WebGL2RenderingContext,
	p: WebGLProgram,
	names: readonly K[],
): Record<K, WebGLUniformLocation | null> {
	const out = {} as Record<K, WebGLUniformLocation | null>;
	for (const n of names) out[n] = gl.getUniformLocation(p, n);
	return out;
}

export function activate(gl: WebGL2RenderingContext, p: WebGLProgram) {
	// biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
	gl.useProgram(p);
}
