import { num, pidOf } from "../data";
import type {
	AudioPlan,
	FxContext,
	FxFrame,
	FxMod,
	FxTexture,
	ModData,
	ModEnv,
	ModFactory,
	PostStep,
} from "../engine";
import type { PostKind } from "../post";
import type { Director } from "../track";
import type { Lang } from "../types";

type Fields = Record<string, unknown>;
type Vec2 = [number, number];
type Rgba = [number, number, number, number];
type Kind = "df" | "d321";
type Bind = { s: Fields; key: string; d: Director };
type CanvasInfo = { plane: number; ref: Vec2; mode: number; match: number };
type Graphic = {
	canvas: CanvasInfo;
	pos: Vec2;
	size: Vec2;
	pivot: Vec2;
	z: number;
	turn: Vec2;
	color: Rgba;
	mat: Fields | null;
	group: boolean;
};
type Material = {
	floats: Map<string, unknown>;
	colors: Map<string, unknown>;
	texs: Map<string, unknown>;
};
type TexSlot = { pid: string | null; st: Rgba };
type Label = {
	pos: Vec2;
	size: number;
	color: Rgba;
	font: string | null;
	text: string;
};
type Paint = {
	tex: FxTexture;
	ppu: number;
	key: string;
	pad: number;
	vw: number;
};

const HUD_WORLD = 0.01;
const FPS = 60;
const STUTTER_PITCH = 0.75;
const STUTTER_TIME = 4;
const STUTTER_CLIP = 0.0078125;
const DIALOG_RATE = 0.001;
const DIALOG_HOLD = 6;
const DIALOG_GAP = 0.001;
const DIALOG_ENTER = 0.2;
const DIALOG_DIM = 0.6;
const FLICKER_MIN = 0.7;
const FLICKER_MAX = 1.4;
const FLICKER_SEED = 0x2b7e1516;
const GLYPHS = "0123456789:.";
const COLON = 10;
const DOT = 11;
const DP_PER_H = 400;
const DIGIT_FONT =
	'"Source Han Sans SC", "Noto Sans CJK SC", "PingFang SC", "Hiragino Sans", "Microsoft YaHei", system-ui, sans-serif';
const LABEL_FALLBACK = 'Saira, "Arial Narrow", system-ui, sans-serif';
const SANS = {
	en: 'Roboto, "Noto Sans", system-ui, -apple-system, "Segoe UI", sans-serif',
	zh: '"Source Han Sans SC", "Noto Sans CJK SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif',
	ja: '"Source Han Sans JP", "Noto Sans CJK JP", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", Meiryo, system-ui, sans-serif',
} as const;

const DIALOG: Record<Lang, { title: string; content: string; ok: string }> = {
	en: {
		title: "PhigrOS Crashed",
		content:
			"The simulation has ended.\nThank you for your participation. \nMay we meet again in the tower.",
		ok: "OK",
	},
	zh: {
		title: "PhigrOS已崩溃",
		content: "模拟结束，谢谢你的参与。\n愿我们在塔中重聚。",
		ok: "好",
	},
	ja: {
		title: "PhigrOSがクラッシュしました",
		content:
			"PhigrOS崩壊、シミュレーション終了。\nご参加ありがとうございました。\nまた塔の中でお会いしましょう。",
		ok: "OK",
	},
};

const CHAINS: Record<Kind, [string, PostKind][]> = {
	df: [
		["bloom", "BloomSettings"],
		["radialBlur", "RadialBlurSettings"],
		["vignettePlus", "VignettePlusSettings"],
		["esc", "Exposure_Saturate_ContrastSettings"],
	],
	d321: [
		["esc", "Exposure_Saturate_ContrastSettings"],
		["glitch", "GlitchSettings"],
		["bloom", "BloomSettings"],
		["rgbShift", "RGBShiftSettings"],
	],
};

const BINDINGS: Record<string, [string, string][]> = {
	esc: [
		["brightness", "exposure"],
		["contrast", "contrast"],
		["saturation", "saturation"],
	],
	radialBlur: [
		["radius", "radialBlurRadius"],
		["deform", "radialBlurDeform"],
	],
	bloom: [
		["radius", "bloomRadius"],
		["threshold", "threshold"],
		["brightness", "brightness"],
		["intensity", "intensity"],
	],
	vignettePlus: [
		["smoothness", "smoothness"],
		["radius", "vignetteRadius"],
		["darkness", "darkness"],
		["noiseBrightness", "noiseBrightness"],
		["noiseSaturation", "noiseSaturation"],
		["lineOpacity", "lineOpacity"],
	],
	glitch: [["glitchRange", "glitchRange"]],
	rgbShift: [
		["radius", "rgbShiftRadius"],
		["screenDeform", "rgbShiftDeform"],
	],
};

const GRID_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_half;
uniform vec4 u_rect;
uniform vec2 u_pivot;
uniform vec4 u_st;
uniform vec2 u_view;
uniform vec2 u_center;
uniform vec3 u_gridColor;
uniform vec3 u_bloomColor;
uniform vec4 u_ring;
uniform vec3 u_level;
uniform vec4 u_vc;
out vec4 o;
float screen(float a, float b) {
	return 1.0 - (1.0 - a) * (1.0 - b);
}
void main() {
	vec2 pos = (v_uv * 2.0 - 1.0) * u_half;
	vec2 raw = (pos - u_rect.xy) / u_rect.zw + u_pivot;
	vec2 a = raw * u_st.xy + u_st.zw;
	vec2 g = texture(u_tex, vec2(a.x + a.y, a.y - a.x) * 0.70710677).rg;
	vec2 p = pos * (u_view.x / u_view.y) - 0.1 * u_center;
	float d = length(p);
	float r = 0.1 * u_ring.x;
	float w = 0.1 * u_ring.y;
	float e = max(0.5 * w * u_ring.z, 1e-6);
	float ring = smoothstep(0.0, 1.0, (r - d) / e) - smoothstep(0.0, 1.0, (r - w + e - d) / e);
	float base = clamp(screen(ring, u_ring.w), 0.0, 1.0);
	float cover = clamp(screen(g.x * u_level.x, g.y * pow(10.0, u_level.y)), 0.0, 1.0);
	float alpha = base * cover * u_level.z * u_vc.a;
	float bloom = u_level.y * u_level.y * u_level.y;
	vec3 rgb = (g.x * u_gridColor * u_level.x + g.y * u_bloomColor * bloom) * u_vc.rgb;
	o = vec4(rgb * (base * cover * u_level.z) * alpha, 0.0);
}`;

const EDGE_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_main;
uniform sampler2D u_blur;
uniform vec2 u_half;
uniform vec4 u_rect;
uniform vec2 u_pivot;
uniform vec2 u_turn;
uniform vec4 u_st;
uniform float u_shift;
uniform vec3 u_tint;
uniform vec3 u_bloomColor;
uniform vec4 u_k;
uniform vec4 u_vc;
out vec4 o;
float screen(float a, float b) {
	return 1.0 - (1.0 - a) * (1.0 - b);
}
void main() {
	vec2 d = (v_uv * 2.0 - 1.0) * u_half - u_rect.xy;
	vec2 local = vec2(d.x * u_turn.x + d.y * u_turn.y, d.y * u_turn.x - d.x * u_turn.y);
	vec2 raw = local / u_rect.zw + u_pivot;
	if (raw.x < 0.0 || raw.x > 1.0 || raw.y < 0.0 || raw.y > 1.0) discard;
	vec2 s = raw * u_st.xy + u_st.zw + vec2(u_shift, 0.0);
	vec2 e = texture(u_main, s).rb;
	vec2 eb = texture(u_blur, s).rb;
	float m = texture(u_main, raw).g;
	m *= m;
	float lit = m * (e.x * u_k.x + e.y * u_k.y);
	vec3 col = clamp(1.0 - (1.0 - 0.8 * u_tint) * (1.0 - lit * u_tint), 0.0, 1.0);
	vec3 glow = clamp(m * (eb.x * u_k.x + eb.y * u_k.y) * u_bloomColor * u_k.z * (0.8 * u_bloomColor), 0.0, 1.0);
	vec3 rgb = (1.0 - (1.0 - glow) * (1.0 - col)) * u_vc.rgb;
	float cover = clamp(screen(e.x, e.y), 0.0, 1.0);
	float halo = clamp(screen(eb.x * u_k.x, eb.y * u_k.y), 0.0, 1.0);
	float a = m * clamp(screen(halo * u_k.z, cover), 0.0, 1.0) * u_k.w * u_vc.a;
	o = vec4(rgb * a, 0.0);
}`;

const GRID_UNIFORMS = [
	"u_tex",
	"u_half",
	"u_rect",
	"u_pivot",
	"u_st",
	"u_view",
	"u_center",
	"u_gridColor",
	"u_bloomColor",
	"u_ring",
	"u_level",
	"u_vc",
] as const;

const EDGE_UNIFORMS = [
	"u_main",
	"u_blur",
	"u_half",
	"u_rect",
	"u_pivot",
	"u_turn",
	"u_st",
	"u_shift",
	"u_tint",
	"u_bloomColor",
	"u_k",
	"u_vc",
] as const;

type Locs<K extends string> = Record<K, WebGLUniformLocation | null>;

function field(o: unknown, key: string): unknown {
	return o && typeof o === "object" ? (o as Fields)[key] : undefined;
}

function vec2(v: unknown, x = 0, y = 0): Vec2 {
	return [num(field(v, "x"), x), num(field(v, "y"), y)];
}

function rgba(v: unknown, d: Rgba = [1, 1, 1, 1]): Rgba {
	return [
		num(field(v, "r"), d[0]),
		num(field(v, "g"), d[1]),
		num(field(v, "b"), d[2]),
		num(field(v, "a"), d[3]),
	];
}

function pairs(v: unknown): Map<string, unknown> {
	const out = new Map<string, unknown>();
	if (!Array.isArray(v)) return out;
	for (const e of v) {
		if (Array.isArray(e) && typeof e[0] === "string") out.set(e[0], e[1]);
		else {
			const k = field(e, "first");
			if (typeof k === "string") out.set(k, field(e, "second"));
		}
	}
	return out;
}

function material(data: Fields | null): Material {
	const props = field(data, "m_SavedProperties");
	return {
		floats: pairs(field(props, "m_Floats")),
		colors: pairs(field(props, "m_Colors")),
		texs: pairs(field(props, "m_TexEnvs")),
	};
}

function texSlot(m: Material, key: string): TexSlot {
	const e = m.texs.get(key);
	const s = vec2(field(e, "m_Scale"), 1, 1);
	const o = vec2(field(e, "m_Offset"), 0, 0);
	return { pid: pidOf(field(e, "m_Texture")), st: [s[0], s[1], o[0], o[1]] };
}

function track(data: ModData, mb: Fields, name: string): Director | null {
	const v = mb[name];
	if (!v || typeof v !== "object" || !Array.isArray(field(v, "keys"))) {
		return null;
	}
	const d = data.director(v);
	return d.size ? d : null;
}

function ev(d: Director | null, t: number, fallback: number): number {
	return d ? d.evaluate(t) : fallback;
}

function data2(data: ModData, pid: string | null): Fields {
	return data.obj(pid)?.data ?? {};
}

function graphic(data: ModData, ref: unknown, child: string): Graphic | null {
	const root = data.gameObject(pidOf(ref));
	const go = root ? data.find(child, root) : null;
	if (!root || !go) return null;
	const tr = data2(data, data.transform(go));
	const img = data.component(go, "Image")?.[1].data ?? {};
	const canvas = data.component(root, "Canvas")?.[1].data ?? {};
	const scaler = data.component(root, "CanvasScaler")?.[1].data ?? {};
	const q = tr.m_LocalRotation;
	const angle = 2 * Math.atan2(num(field(q, "z")), num(field(q, "w"), 1));
	return {
		canvas: {
			plane: num(canvas.m_PlaneDistance, 100),
			ref: vec2(scaler.m_ReferenceResolution, 800, 600),
			mode: num(scaler.m_ScreenMatchMode),
			match: num(scaler.m_MatchWidthOrHeight),
		},
		pos: vec2(tr.m_AnchoredPosition),
		size: vec2(tr.m_SizeDelta, 100, 100),
		pivot: vec2(tr.m_Pivot, 0.5, 0.5),
		z: num(field(tr.m_LocalPosition, "z")),
		turn: [Math.cos(angle), Math.sin(angle)],
		color: rgba(img.m_Color),
		mat: data.ref(img.m_Material)?.data ?? null,
		group: data.component(root, "CanvasGroup") !== null,
	};
}

function unitsPerHeight(c: CanvasInfo, aspect: number): number {
	const sw = aspect / Math.max(1, c.ref[0]);
	const sh = 1 / Math.max(1, c.ref[1]);
	let scale: number;
	if (c.mode === 1) scale = Math.min(sw, sh);
	else if (c.mode === 2) scale = Math.max(sw, sh);
	else {
		const k = Math.min(Math.max(c.match, 0), 1);
		scale = 2 ** ((1 - k) * Math.log2(sw) + k * Math.log2(sh));
	}
	return 1 / scale;
}

function label(data: ModData, go: string | null, base: Vec2): Label | null {
	if (!go) return null;
	const text = data.component(go, "Text")?.[1].data;
	if (!text) return null;
	const tr = data2(data, data.transform(go));
	const p = vec2(tr.m_AnchoredPosition);
	const fd = text.m_FontData;
	return {
		pos: [base[0] + p[0], base[1] + p[1]],
		size: num(field(fd, "m_FontSize"), 14),
		color: rgba(text.m_Color),
		font: pidOf(field(fd, "m_Font")),
		text: String(text.m_Text ?? ""),
	};
}

function flicker(t: number): number {
	const k = Math.floor(t * FPS) | 0;
	let z = Math.imul(k ^ FLICKER_SEED, 0x9e3779b1) >>> 0;
	z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
	z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
	z = (z ^ (z >>> 16)) >>> 0;
	return FLICKER_MIN + (FLICKER_MAX - FLICKER_MIN) * (z / 4294967296);
}

function stutter(): { wall: number; span: number; repeat: number } {
	const clip = STUTTER_TIME * STUTTER_CLIP;
	const frames = Math.max(1, Math.ceil(clip * FPS - 1e-9));
	const wall = frames / FPS;
	let e = 0;
	let repeat = 0;
	while (e <= STUTTER_TIME && repeat < 100000) {
		e = Math.fround(e + Math.fround(1 / FPS) + clip);
		repeat++;
	}
	return { wall, span: wall * STUTTER_PITCH, repeat };
}

function activate(gl: WebGL2RenderingContext, p: WebGLProgram) {
	// biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
	gl.useProgram(p);
}

function locate<K extends string>(
	gl: WebGL2RenderingContext,
	p: WebGLProgram,
	names: readonly K[],
): Locs<K> {
	const out = {} as Locs<K>;
	for (const n of names) out[n] = gl.getUniformLocation(p, n);
	return out;
}

const WRAPS = [10497, 33071, 33648, 33071];

function wrapLines(g: CanvasRenderingContext2D, text: string, max: number) {
	const out: string[] = [];
	for (const raw of text.split("\n")) {
		const para = raw.trimEnd();
		if (g.measureText(para).width <= max) {
			out.push(para);
			continue;
		}
		let line = "";
		for (const ch of para) {
			const next = line + ch;
			if (line && g.measureText(next).width > max) {
				const cut = line.lastIndexOf(" ");
				if (cut > 0 && ch !== " ") {
					out.push(line.slice(0, cut));
					line = line.slice(cut + 1) + ch;
				} else {
					out.push(line);
					line = ch === " " ? "" : ch;
				}
				continue;
			}
			line = next;
		}
		if (line) out.push(line);
	}
	return out;
}

function roundRect(
	g: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
) {
	g.beginPath();
	g.moveTo(x + r, y);
	g.arcTo(x + w, y, x + w, y + h, r);
	g.arcTo(x + w, y + h, x, y + h, r);
	g.arcTo(x, y + h, x, y, r);
	g.arcTo(x, y, x + w, y, r);
	g.closePath();
}

class TimeMod implements FxMod {
	private readonly binds: Bind[] = [];
	private readonly chain: PostStep[] = [];
	private esc: Fields | null = null;
	private readonly grid: Graphic | null;
	private readonly edge: Graphic | null;
	private readonly black: Graphic | null;
	private readonly gridK: {
		center: Rgba;
		grid: Rgba;
		bloom: Rgba;
		gb: number;
		bb: number;
	};
	private readonly edgeK: {
		tint: Rgba;
		bloom: Rgba;
		body: number;
		edge: number;
		glow: number;
		opacity: number;
		shift: number;
	};
	private readonly gridTex: TexSlot;
	private readonly edgeTex: TexSlot;
	private readonly blurTex: TexSlot;
	private readonly gridTracks: (Director | null)[];
	private readonly gridDefaults: number[];
	private readonly edgeY: Director | null;
	private readonly edgeAlpha: Director | null;
	private readonly blackBg: Director | null;
	private readonly countTrack: Director | null;
	private readonly closeCorner: number;
	private readonly countFrom: number;
	private readonly countTo: number;
	private readonly overTime: number;
	private readonly endTime: number;
	private readonly dialogFrom: number;
	private readonly bg: { pos: Vec2; size: Vec2; color: Rgba } | null = null;
	private readonly time: Label | null = null;
	private readonly caption: Label | null = null;
	private readonly v = {
		ring: [0, 0, 1, 0] as Rgba,
		global: 0,
		edgeY: 0,
		edgeAlpha: 1,
		black: 0,
		count: 0,
		dialog: -1,
	};
	private readonly codes = new Uint8Array(5);
	private readonly adv = new Float64Array(GLYPHS.length);
	private readonly cellX = new Float64Array(GLYPHS.length);
	private readonly cellW = new Float64Array(GLYPHS.length);
	private at = Number.NaN;
	private gridProg: {
		p: WebGLProgram;
		u: Locs<(typeof GRID_UNIFORMS)[number]>;
	} | null = null;
	private edgeProg: {
		p: WebGLProgram;
		u: Locs<(typeof EDGE_UNIFORMS)[number]>;
	} | null = null;
	private readonly samplers = new Map<string, WebGLSampler>();
	private paper: HTMLCanvasElement | null = null;
	private atlas: Paint | null = null;
	private tag: Paint | null = null;
	private card: Paint | null = null;
	private gl: WebGL2RenderingContext | null = null;

	constructor(
		private readonly kind: Kind,
		private readonly data: ModData,
		private readonly env: ModEnv,
	) {
		const script =
			kind === "df" ? "DFLevelEffect" : "Destruction321LevelEffect";
		const mb = data.script(script)?.[1].data ?? {};
		for (const [name, kindName] of CHAINS[kind]) {
			const o = data.ref(mb[name]);
			if (!o) continue;
			const s: Fields = { ...o.data, enabled: 1 };
			this.chain.push({ kind: kindName, s, id: `${script}.${name}` });
			if (name === "esc") this.esc = s;
			for (const [key, tname] of BINDINGS[name] ?? []) {
				const d = track(data, mb, tname);
				if (d) this.binds.push({ s, key, d });
			}
		}
		this.grid = graphic(data, mb.grid, "Grid");
		this.edge = graphic(data, mb.edge, "Edge");
		this.black = graphic(data, mb.blackBg, "Image");
		const gridMat = material(
			data.ref(mb.gridMat)?.data ?? this.grid?.mat ?? null,
		);
		const edgeMat = material(this.edge?.mat ?? null);
		this.gridTex = texSlot(gridMat, "_MainTex");
		this.edgeTex = texSlot(edgeMat, "_MainTex");
		this.blurTex = texSlot(edgeMat, "_BlurTex");
		this.gridK = {
			center: rgba(gridMat.colors.get("_Center"), [0.5, 0.5, 1, 1]),
			grid: rgba(gridMat.colors.get("_GridColor")),
			bloom: rgba(gridMat.colors.get("_BloomColor")),
			gb: num(gridMat.floats.get("_GridBrightness"), 1),
			bb: num(gridMat.floats.get("_BloomBrightness"), 1),
		};
		this.edgeK = {
			tint: rgba(edgeMat.colors.get("_Tint")),
			bloom: rgba(edgeMat.colors.get("_BloomColor")),
			body: num(edgeMat.floats.get("_BodyBrightness"), 1),
			edge: num(edgeMat.floats.get("_EdgeBrightness"), 1),
			glow: num(edgeMat.floats.get("_Bloom"), 0),
			opacity: num(edgeMat.floats.get("_Opacity"), 1),
			shift: num(edgeMat.floats.get("_TimeShift"), 0),
		};
		const props = [
			"_Radius",
			"_Thickness",
			"_Smoothness",
			"_BaseBrightness",
			"_GlobalBrightness",
		];
		const names = [
			"gridRadius",
			"gridThickness",
			"gridSmoothness",
			"gridBaseBrightness",
			"gridGlobalBrightness",
		];
		this.gridDefaults = props.map((p) => num(gridMat.floats.get(p), 0));
		this.gridTracks = names.map((n) => track(data, mb, n));
		this.edgeY = track(data, mb, "edgePosY");
		this.edgeAlpha = track(data, mb, "edgeAlpha");
		this.blackBg = track(data, mb, "blackBgOpacity");
		this.countTrack = track(data, mb, "countDownTime");
		this.closeCorner = num(mb.closeCornerUITime, Number.POSITIVE_INFINITY);
		this.countFrom = num(mb.openCountDownTime, Number.POSITIVE_INFINITY);
		this.countTo = num(mb.closeAllUITime, Number.POSITIVE_INFINITY);
		this.overTime = num(mb.overTime, Number.POSITIVE_INFINITY);
		this.endTime = num(mb.endTime, Number.POSITIVE_INFINITY);
		const st = stutter();
		this.dialogFrom = this.endTime + st.span + DIALOG_GAP;
		const count = data.gameObject(pidOf(mb.countDown));
		if (count) {
			const tr = data2(data, data.transform(count));
			const root = vec2(tr.m_AnchoredPosition);
			const bgGo = data.find("BG", count);
			if (bgGo) {
				const btr = data2(data, data.transform(bgGo));
				const p = vec2(btr.m_AnchoredPosition);
				this.bg = {
					pos: [root[0] + p[0], root[1] + p[1]],
					size: vec2(btr.m_SizeDelta, 100, 100),
					color: rgba(data.component(bgGo, "Image")?.[1].data.m_Color),
				};
			}
			const ctl = data.component(count, "CountDownTimeControl")?.[1].data;
			const timeGo =
				data.gameObject(pidOf(ctl?.timeText)) ?? data.find("Time", count);
			this.time = label(data, timeGo, root);
			const other = data
				.children(count)
				.find((c) => c !== timeGo && data.component(c, "Text") !== null);
			this.caption = label(data, other ?? null, root);
		}
	}

	setup(ctx: FxContext) {
		const gl = ctx.gl;
		this.gl = gl;
		if (this.grid) {
			const p = ctx.program("c8time:grid", GRID_FS);
			this.gridProg = { p, u: locate(gl, p, GRID_UNIFORMS) };
		}
		if (this.edge) {
			const p = ctx.program("c8time:edge", EDGE_FS);
			this.edgeProg = { p, u: locate(gl, p, EDGE_UNIFORMS) };
		}
		for (const slot of [this.gridTex, this.edgeTex, this.blurTex]) {
			if (slot.pid) this.sampler(gl, slot.pid);
		}
		if (this.caption?.font) ctx.font(this.caption.font);
	}

	private sampler(
		gl: WebGL2RenderingContext,
		pid: string,
	): WebGLSampler | null {
		const hit = this.samplers.get(pid);
		if (hit) return hit;
		const s = gl.createSampler();
		if (!s) return null;
		const ts = field(this.data.obj(pid)?.data, "m_TextureSettings");
		const filter =
			num(field(ts, "m_FilterMode"), 1) === 0 ? gl.NEAREST : gl.LINEAR;
		gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, filter);
		gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, filter);
		gl.samplerParameteri(
			s,
			gl.TEXTURE_WRAP_S,
			WRAPS[num(field(ts, "m_WrapU"))] ?? gl.REPEAT,
		);
		gl.samplerParameteri(
			s,
			gl.TEXTURE_WRAP_T,
			WRAPS[num(field(ts, "m_WrapV"))] ?? gl.REPEAT,
		);
		this.samplers.set(pid, s);
		return s;
	}

	private update(t: number) {
		if (t === this.at) return;
		this.at = t;
		for (const b of this.binds) b.s[b.key] = b.d.evaluate(t);
		const esc = this.esc;
		if (esc && t > this.overTime && t < this.endTime) {
			esc.brightness = num(esc.brightness, 1) * flicker(t);
		}
		const v = this.v;
		const tr = this.gridTracks;
		const df = this.gridDefaults;
		v.ring[0] = ev(tr[0] ?? null, t, df[0] ?? 1);
		v.ring[1] = ev(tr[1] ?? null, t, df[1] ?? 1);
		v.ring[2] = ev(tr[2] ?? null, t, df[2] ?? 1);
		v.ring[3] = ev(tr[3] ?? null, t, df[3] ?? 0);
		v.global = ev(tr[4] ?? null, t, df[4] ?? 0);
		v.edgeY = ev(this.edgeY, t, this.edge?.pos[1] ?? 0);
		v.edgeAlpha = this.edge?.group ? ev(this.edgeAlpha, t, 1) : 1;
		v.black = ev(this.blackBg, t, 0);
		v.count = ev(this.countTrack, t, 0);
		v.dialog =
			this.kind === "d321" && t >= this.dialogFrom
				? (t - this.dialogFrom) / DIALOG_RATE
				: -1;
	}

	frame(t: number, out: FxFrame) {
		this.update(t);
		for (const s of this.chain) out.post.push(s);
		if (t > this.closeCorner) out.caption = 0;
	}

	under(ctx: FxContext, t: number) {
		this.update(t);
		this.drawBlack(ctx);
		this.drawGrid(ctx);
		this.drawEdge(ctx);
	}

	over(ctx: FxContext, t: number) {
		if (this.kind !== "df" || !(t > this.countFrom) || t > this.countTo) return;
		this.update(t);
		this.drawCountdown(ctx);
	}

	top(ctx: FxContext, t: number) {
		if (this.kind !== "d321") return;
		this.update(t);
		if (this.v.dialog >= 0) this.drawDialog(ctx, this.v.dialog);
	}

	audio(): AudioPlan {
		if (this.kind !== "d321" || !Number.isFinite(this.endTime)) return {};
		const at = this.endTime;
		const st = stutter();
		const stop = at + st.repeat * st.wall;
		return {
			hitsUntil: at,
			script: {
				at,
				segments: [
					{
						from: at,
						to: at + st.span,
						rate: STUTTER_PITCH,
						repeat: st.repeat,
					},
					{
						from: this.dialogFrom,
						to: this.dialogFrom + DIALOG_RATE * (DIALOG_HOLD + 1),
						rate: DIALOG_RATE,
					},
				],
			},
			music: [
				{ at: stop - 0.005, gain: 1 },
				{ at: stop, gain: 0 },
			],
			end: stop + DIALOG_HOLD,
		};
	}

	private drawBlack(ctx: FxContext) {
		const b = this.black;
		const a = this.v.black;
		if (!b || !(a > 0)) return;
		const k = (2 * ctx.world.halfH) / unitsPerHeight(b.canvas, ctx.w / ctx.h);
		ctx.rect({
			x: b.pos[0] * k,
			y: b.pos[1] * k,
			w: b.size[0] * k,
			h: b.size[1] * k,
			pivot: b.pivot,
			color: [b.color[0], b.color[1], b.color[2], Math.min(1, a)],
		});
	}

	private drawGrid(ctx: FxContext) {
		const g = this.grid;
		const prog = this.gridProg;
		const v = this.v;
		if (!g || !prog || !(v.global > 0) || !this.gridTex.pid) return;
		const tex = ctx.texture(this.gridTex.pid);
		if (!tex) return;
		const gl = ctx.gl;
		const units = unitsPerHeight(g.canvas, ctx.w / ctx.h);
		const k = (2 * ctx.world.halfH) / units;
		const m = this.gridK;
		const u = prog.u;
		activate(gl, prog.p);
		gl.uniform1i(u.u_tex, 0);
		gl.uniform2f(u.u_half, (units * ctx.w) / ctx.h / 2, units / 2);
		gl.uniform4f(u.u_rect, g.pos[0], g.pos[1], g.size[0], g.size[1]);
		gl.uniform2f(u.u_pivot, g.pivot[0], g.pivot[1]);
		const st = this.gridTex.st;
		gl.uniform4f(u.u_st, st[0], st[1], st[2], st[3]);
		gl.uniform2f(u.u_view, k, g.canvas.plane + g.z * k);
		gl.uniform2f(u.u_center, m.center[0], m.center[1]);
		gl.uniform3f(u.u_gridColor, m.grid[0], m.grid[1], m.grid[2]);
		gl.uniform3f(u.u_bloomColor, m.bloom[0], m.bloom[1], m.bloom[2]);
		gl.uniform4f(u.u_ring, v.ring[0], v.ring[1], v.ring[2], v.ring[3]);
		gl.uniform3f(u.u_level, m.gb, m.bb, v.global);
		gl.uniform4f(u.u_vc, g.color[0], g.color[1], g.color[2], g.color[3]);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, tex.tex);
		gl.bindSampler(0, this.sampler(gl, this.gridTex.pid));
		ctx.blend("add");
		ctx.quad();
		gl.bindSampler(0, null);
		ctx.blend("premul");
	}

	private drawEdge(ctx: FxContext) {
		const g = this.edge;
		const prog = this.edgeProg;
		const v = this.v;
		const m = this.edgeK;
		const opacity = m.opacity;
		if (!g || !prog || !this.edgeTex.pid || !this.blurTex.pid) return;
		if (!(v.edgeAlpha * opacity * g.color[3] > 0)) return;
		const units = unitsPerHeight(g.canvas, ctx.w / ctx.h);
		const reach =
			(Math.abs(g.turn[1]) * g.size[0] + Math.abs(g.turn[0]) * g.size[1]) / 2;
		if (v.edgeY + reach <= -units / 2 || v.edgeY - reach >= units / 2) return;
		const main = ctx.texture(this.edgeTex.pid);
		const blur = ctx.texture(this.blurTex.pid);
		if (!main || !blur) return;
		const gl = ctx.gl;
		const u = prog.u;
		activate(gl, prog.p);
		gl.uniform1i(u.u_main, 0);
		gl.uniform1i(u.u_blur, 1);
		gl.uniform2f(u.u_half, (units * ctx.w) / ctx.h / 2, units / 2);
		gl.uniform4f(u.u_rect, g.pos[0], v.edgeY, g.size[0], g.size[1]);
		gl.uniform2f(u.u_pivot, g.pivot[0], g.pivot[1]);
		gl.uniform2f(u.u_turn, g.turn[0], g.turn[1]);
		const st = this.edgeTex.st;
		gl.uniform4f(u.u_st, st[0], st[1], st[2], st[3]);
		gl.uniform1f(u.u_shift, (ctx.time / 20) * 0.1 + m.shift);
		gl.uniform3f(u.u_tint, m.tint[0], m.tint[1], m.tint[2]);
		gl.uniform3f(u.u_bloomColor, m.bloom[0], m.bloom[1], m.bloom[2]);
		gl.uniform4f(u.u_k, m.body, m.edge, m.glow, opacity);
		gl.uniform4f(
			u.u_vc,
			g.color[0],
			g.color[1],
			g.color[2],
			g.color[3] * v.edgeAlpha,
		);
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, blur.tex);
		gl.bindSampler(1, this.sampler(gl, this.blurTex.pid));
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, main.tex);
		gl.bindSampler(0, this.sampler(gl, this.edgeTex.pid));
		ctx.blend("add");
		ctx.quad();
		gl.bindSampler(0, null);
		gl.bindSampler(1, null);
		ctx.blend("premul");
	}

	private pen(): CanvasRenderingContext2D | null {
		if (typeof document === "undefined") return null;
		this.paper ??= document.createElement("canvas");
		return this.paper.getContext("2d");
	}

	private upload(
		gl: WebGL2RenderingContext,
		prev: Paint | null,
		w: number,
		h: number,
	): FxTexture | null {
		const c = this.paper;
		if (!c) return null;
		const tex = prev?.tex.tex ?? gl.createTexture();
		if (!tex) return null;
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		return { tex, w, h, layers: 1, array: false };
	}

	private glyphs(ctx: FxContext, ppu: number): Paint | null {
		const time = this.time;
		if (!time) return null;
		if (this.atlas && this.atlas.ppu === ppu) return this.atlas;
		const g = this.pen();
		const c = this.paper;
		if (!g || !c) return null;
		const px = Math.max(1, time.size * HUD_WORLD * ppu);
		const font = `400 ${px}px ${DIGIT_FONT}`;
		g.font = font;
		const probe = g.measureText("0");
		const asc = Math.ceil(probe.fontBoundingBoxAscent || px * 0.88);
		const desc = Math.ceil(probe.fontBoundingBoxDescent || px * 0.24);
		const pad = Math.ceil(px * 0.2) + 1;
		let x = 0;
		for (let i = 0; i < GLYPHS.length; i++) {
			const a = g.measureText(GLYPHS.charAt(i)).width;
			this.adv[i] = a;
			this.cellX[i] = x;
			this.cellW[i] = Math.ceil(a) + pad * 2;
			x += Math.ceil(a) + pad * 2 + 2;
		}
		c.width = Math.max(1, x);
		c.height = asc + desc + pad * 2;
		g.clearRect(0, 0, c.width, c.height);
		g.font = font;
		g.fillStyle = "#ffffff";
		g.textBaseline = "alphabetic";
		g.textAlign = "left";
		for (let i = 0; i < GLYPHS.length; i++) {
			g.fillText(GLYPHS.charAt(i), (this.cellX[i] ?? 0) + pad, pad + asc);
		}
		const tex = this.upload(ctx.gl, this.atlas, c.width, c.height);
		if (!tex) return null;
		this.atlas = { tex, ppu, key: "glyphs", pad, vw: ctx.w };
		return this.atlas;
	}

	private labelTex(ctx: FxContext, ppu: number): Paint | null {
		const cap = this.caption;
		if (!cap) return null;
		const family = cap.font ? ctx.font(cap.font) : null;
		const key = family ?? "";
		if (this.tag && this.tag.ppu === ppu && this.tag.key === key)
			return this.tag;
		const px = Math.max(1, cap.size * HUD_WORLD * ppu);
		const font = family
			? `400 ${px}px "${family}", system-ui, sans-serif`
			: `600 ${px}px ${LABEL_FALLBACK}`;
		const g = this.pen();
		const c = this.paper;
		if (!g || !c) return null;
		g.font = font;
		const m = g.measureText(cap.text);
		const asc = Math.ceil(m.fontBoundingBoxAscent || px * 0.88);
		const desc = Math.ceil(m.fontBoundingBoxDescent || px * 0.24);
		const pad = Math.ceil(px * 0.2) + 1;
		c.width = Math.max(1, Math.ceil(m.width) + pad * 2);
		c.height = asc + desc + pad * 2;
		g.clearRect(0, 0, c.width, c.height);
		g.font = font;
		g.fillStyle = "#ffffff";
		g.textBaseline = "alphabetic";
		g.textAlign = "center";
		g.fillText(cap.text, c.width / 2, pad + asc);
		const tex = this.upload(ctx.gl, this.tag, c.width, c.height);
		if (!tex) return null;
		this.tag = { tex, ppu, key, pad, vw: ctx.w };
		return this.tag;
	}

	private digits(v: number): number {
		const c = this.codes;
		const x = Math.max(0, Math.fround(v));
		if (x < 10) {
			const n = Math.floor(x * 100 + 0.5 + 1e-7);
			const whole = Math.min(99, Math.floor(n / 100));
			const frac = n % 100;
			c[0] = Math.floor(whole / 10);
			c[1] = whole % 10;
			c[2] = DOT;
			c[3] = Math.floor(frac / 10);
			c[4] = frac % 10;
		} else {
			const whole = Math.min(99, Math.floor(x));
			c[0] = 0;
			c[1] = 0;
			c[2] = COLON;
			c[3] = Math.floor(whole / 10);
			c[4] = whole % 10;
		}
		return 5;
	}

	private drawCountdown(ctx: FxContext) {
		const ppu = ctx.h / (2 * ctx.world.halfH);
		const bg = this.bg;
		if (bg) {
			ctx.rect({
				x: bg.pos[0] * HUD_WORLD,
				y: bg.pos[1] * HUD_WORLD,
				w: bg.size[0] * HUD_WORLD,
				h: bg.size[1] * HUD_WORLD,
				color: bg.color,
			});
		}
		const time = this.time;
		const atlas = this.glyphs(ctx, ppu);
		if (time && atlas) {
			const n = this.digits(this.v.count);
			const pad = atlas.pad;
			let width = 0;
			for (let i = 0; i < n; i++) width += this.adv[this.codes[i] ?? 0] ?? 0;
			let pen = -width / 2;
			const cx = time.pos[0] * HUD_WORLD;
			const cy = time.pos[1] * HUD_WORLD;
			const tw = atlas.tex.w;
			for (let i = 0; i < n; i++) {
				const k = this.codes[i] ?? 0;
				const cw = this.cellW[k] ?? 0;
				const x0 = this.cellX[k] ?? 0;
				ctx.rect({
					x: cx + (pen - pad + cw / 2) / ppu,
					y: cy,
					w: cw / ppu,
					h: atlas.tex.h / ppu,
					tex: atlas.tex,
					uv: [x0 / tw, 0, (x0 + cw) / tw, 1],
					color: time.color,
				});
				pen += this.adv[k] ?? 0;
			}
		}
		const cap = this.caption;
		const tag = this.labelTex(ctx, ppu);
		if (cap && tag) {
			ctx.rect({
				x: cap.pos[0] * HUD_WORLD,
				y: cap.pos[1] * HUD_WORLD,
				w: tag.tex.w / ppu,
				h: tag.tex.h / ppu,
				tex: tag.tex,
				color: cap.color,
			});
		}
	}

	private dialogTex(ctx: FxContext, ppu: number): Paint | null {
		const key = this.env.lang;
		const card = this.card;
		if (card && card.key === key && card.ppu === ppu && card.vw === ctx.w) {
			return card;
		}
		const g = this.pen();
		const c = this.paper;
		if (!g || !c) return null;
		const lang = this.env.lang;
		const text = DIALOG[lang] ?? DIALOG.en;
		const family = SANS[lang] ?? SANS.en;
		const dp = ctx.h / DP_PER_H;
		const cardW = Math.round(ctx.w * 0.65 - 32 * dp);
		const inner = cardW - 48 * dp;
		const titleFont = `500 ${20 * dp}px ${family}`;
		const bodyFont = `400 ${16 * dp}px ${family}`;
		const buttonFont = `500 ${14 * dp}px ${SANS.en}`;
		g.font = titleFont;
		const titles = wrapLines(g, text.title, inner);
		g.font = bodyFont;
		const body = wrapLines(g, text.content, inner);
		const titleLine = 28 * dp;
		const bodyLine = 24 * dp;
		const cardH = Math.round(
			24 * dp +
				titles.length * titleLine +
				16 * dp +
				body.length * bodyLine +
				24 * dp +
				52 * dp,
		);
		const margin = Math.ceil(40 * dp);
		c.width = cardW + margin * 2;
		c.height = cardH + margin * 2;
		g.clearRect(0, 0, c.width, c.height);
		g.save();
		g.shadowColor = "rgba(0, 0, 0, 0.35)";
		g.shadowBlur = 24 * dp;
		g.shadowOffsetY = 9 * dp;
		g.fillStyle = "#ffffff";
		roundRect(g, margin, margin, cardW, cardH, 4 * dp);
		g.fill();
		g.restore();
		g.textAlign = "left";
		g.textBaseline = "middle";
		let y = margin + 24 * dp;
		g.font = titleFont;
		g.fillStyle = "rgba(0, 0, 0, 0.87)";
		for (const l of titles) {
			g.fillText(l, margin + 24 * dp, y + titleLine / 2);
			y += titleLine;
		}
		y += 16 * dp;
		g.font = bodyFont;
		g.fillStyle = "rgba(0, 0, 0, 0.54)";
		for (const l of body) {
			g.fillText(l, margin + 24 * dp, y + bodyLine / 2);
			y += bodyLine;
		}
		y += 24 * dp;
		g.font = buttonFont;
		g.fillStyle = "#009688";
		g.textAlign = "center";
		const ok = text.ok.toUpperCase();
		const bw = Math.max(64 * dp, g.measureText(ok).width + 16 * dp);
		g.fillText(ok, margin + cardW - 8 * dp - bw / 2, y + 26 * dp);
		const tex = this.upload(ctx.gl, this.card, c.width, c.height);
		if (!tex) return null;
		this.card = { tex, ppu, key, pad: margin, vw: ctx.w };
		return this.card;
	}

	private drawDialog(ctx: FxContext, elapsed: number) {
		const p = Math.min(Math.max(elapsed / DIALOG_ENTER, 0), 1);
		const k = 1 - (1 - p) * (1 - p);
		if (!(k > 0)) return;
		const halfW = ctx.world.halfW;
		const halfH = ctx.world.halfH;
		ctx.rect({
			x: 0,
			y: 0,
			w: halfW * 2,
			h: halfH * 2,
			color: [0, 0, 0, DIALOG_DIM * k],
		});
		const ppu = ctx.h / (2 * halfH);
		const card = this.dialogTex(ctx, ppu);
		if (!card) return;
		const scale = 0.9 + 0.1 * k;
		ctx.rect({
			x: 0,
			y: 0,
			w: (card.tex.w / ppu) * scale,
			h: (card.tex.h / ppu) * scale,
			tex: card.tex,
			color: [1, 1, 1, k],
		});
	}

	dispose() {
		const gl = this.gl;
		if (gl) {
			for (const s of this.samplers.values()) gl.deleteSampler(s);
			for (const p of [this.atlas, this.tag, this.card]) {
				if (p) gl.deleteTexture(p.tex.tex);
			}
		}
		this.samplers.clear();
		this.atlas = null;
		this.tag = null;
		this.card = null;
		this.paper = null;
		this.gridProg = null;
		this.edgeProg = null;
	}
}

export const mods: Record<string, ModFactory> = {
	DFLevelEffect: (data, env) => new TimeMod("df", data, env),
	Destruction321LevelEffect: (data, env) => new TimeMod("d321", data, env),
};
