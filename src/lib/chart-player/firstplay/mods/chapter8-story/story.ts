import type { ModData } from "../../data";
import type { FxContext, FxFrame, FxTexture, ModEnv } from "../../engine";
import type { PostStep } from "../../post";
import type { AudioCue, Lang } from "../../types";
import {
	audioSource,
	type Clip,
	clamp01,
	copy,
	field,
	num,
	outCubic,
	pidOf,
	rand,
	refData,
	spritePid,
	vec2,
} from "./common";

const MESSAGES: Record<Lang, readonly string[]> = {
	en: [
		"Perhaps you have already caught on to this.",
		"The flight is a phantom concealing the future, and the Chariot is leading the way to our fate.",
		"The coin has been flipping endlessly from the moment it was tossed,",
		"and what awaits ahead is destruction and rebirth.",
	],
	zh: [
		"你也许也意识到了这件事。",
		"旅船是掩盖未来的虚像，战车正指引着我们的命运。",
		"硬币掷出之后，正逆的转换从未停止。",
		"前方是毁灭亦是重生。",
	],
	ja: [
		"あなたも気付いているかもしれない。",
		"旅船は未来を覆い隠す虚像、戦車は我々の運命を導いている。",
		"コインが投げ出されてから、表と裏は入れ替わり続けてきた。",
		"向かう先は滅びであり、新たな生でもある。",
	],
};

const FONTS: Record<Lang, string> = {
	en: '"Saira", "Source Han Sans SC", "Noto Sans CJK SC", "Noto Sans", "Segoe UI", system-ui, sans-serif',
	zh: '"Source Han Sans SC", "Noto Sans CJK SC", "PingFang SC", "Hiragino Sans", "Microsoft YaHei", system-ui, sans-serif',
	ja: '"Source Han Sans JP", "Noto Sans CJK JP", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", system-ui, sans-serif',
};

const SEED = 0x0c8a;
const WAIT_MIN = 4.5;
const WAIT_SPAN = 2;
const FIRST_WAIT = 1;
const SHOW = 0.2;
const FLICKER = 0.03;
const HIDE = 0.2;
const HIDE_DROP = 100;
const GLITCH_AT = 14.7;
const SCENE_DELAY = 0.5;
const BLACK_SCREEN = 2;
const GLITCH_STEPS: readonly [number, number][] = [
	[0.2, 0.5],
	[0.1, 0],
	[0.5, 1],
	[0.1, 0],
	[0.5, 3],
	[0.1, 0.5],
];
const GREY_STEP = 4;
const LINE = 1.448;
const MIN_PX = 32;

type Label = { tex: FxTexture; w: number; h: number };

export class Story {
	readonly t0: number;
	readonly ambientAt: number;
	readonly shows: number[];
	readonly hideAt: number;
	readonly retriAt: number;
	readonly glitchAt: number;
	readonly sceneAt: number;
	readonly end: number;
	private readonly texts: readonly string[];
	private readonly font: string;
	private readonly ambient: Clip | null;
	private readonly blip: Clip | null;
	private readonly retri: Clip | null;
	private readonly panel: string | null;
	private readonly glitchTex: string | null;
	private readonly box: [number, number];
	private readonly textBox: [number, number];
	private readonly maxSize: number;
	private readonly unit: number;
	private readonly esc: Record<string, unknown>;
	private readonly glitch: Record<string, unknown>;
	private readonly escStep: PostStep;
	private readonly glitchStep: PostStep;
	private readonly labels: (Label | null)[] = [null, null, null, null];
	private labelH = 0;
	private readonly tint: [number, number, number, number] = [1, 1, 1, 1];

	constructor(
		data: ModData,
		eff: Record<string, unknown>,
		env: ModEnv,
		t0: number,
	) {
		this.t0 = t0;
		const msgGo = pidOf(eff.message);
		const ctrl =
			data.component(msgGo, "MessageController")?.[1].data ??
			({} as Record<string, unknown>);
		this.ambient = audioSource(data, ctrl.ambientAudio);
		this.blip = audioSource(data, ctrl.messageAudio);
		this.retri = audioSource(data, eff.ambientAudio);
		const prefab = pidOf(ctrl.messagePrefab);
		this.panel = spritePid(data, prefab);
		const rt = data.obj(data.transform(prefab))?.data;
		this.box = vec2(rt?.m_SizeDelta, 680, 65);
		const textGo = data.children(prefab)[0] ?? null;
		const textRt = data.obj(data.transform(textGo))?.data;
		const inset = vec2(textRt?.m_SizeDelta, -30, 20);
		this.textBox = [this.box[0] + inset[0], inset[1]];
		const fontData = data.component(textGo, "UnityEngine.UI.Text")?.[1].data
			.m_FontData;
		this.maxSize = num(field(fontData, "m_MaxSize"), 120);
		const scaler = data.component(msgGo, "UnityEngine.UI.CanvasScaler")?.[1]
			.data;
		const ref = vec2(scaler?.m_ReferenceResolution, 800, 600);
		const match = num(scaler?.m_MatchWidthOrHeight, 0.5);
		const aspect = 16 / 9;
		this.unit = 10 * (aspect / ref[0]) ** (1 - match) * (1 / ref[1]) ** match;
		this.esc = copy(refData(data, eff.escSettings));
		this.glitch = copy(refData(data, eff.glitchSettings));
		this.glitchTex = pidOf(this.glitch.glitchTex);
		this.escStep = {
			kind: "Exposure_Saturate_ContrastSettings",
			s: this.esc,
			id: "c8story-esc",
		};
		this.glitchStep = {
			kind: "GlitchSettings",
			s: this.glitch,
			id: "c8story-glitch",
		};
		this.texts = MESSAGES[env.lang] ?? MESSAGES.en;
		this.font = FONTS[env.lang] ?? FONTS.en;
		const wait = (i: number) => WAIT_MIN + WAIT_SPAN * rand(SEED, i, 1);
		this.ambientAt = t0 + FIRST_WAIT;
		this.shows = [];
		let at = this.ambientAt;
		for (let i = 0; i < this.texts.length; i++) {
			at += wait(i);
			this.shows.push(at);
		}
		this.hideAt = at + wait(this.texts.length);
		const target = Math.max(
			0,
			Math.min(this.shows.length - 1, num(eff.targetMessageIndex, 1)),
		);
		this.retriAt = this.shows[target] ?? this.ambientAt;
		this.glitchAt = this.retriAt + GLITCH_AT;
		let steps = 0;
		for (const s of GLITCH_STEPS) steps += s[0];
		const retriLen = this.retri?.length || 16.219206;
		this.sceneAt =
			Math.max(this.retriAt + retriLen, this.glitchAt + steps) + SCENE_DELAY;
		this.end = this.sceneAt + BLACK_SCREEN;
	}

	needs(): string[] {
		const out: string[] = [];
		for (const p of [
			this.panel,
			this.glitchTex,
			this.ambient?.pid,
			this.blip?.pid,
			this.retri?.pid,
		]) {
			if (p) out.push(p);
		}
		return out;
	}

	cues(): AudioCue[] {
		const out: AudioCue[] = [];
		if (this.ambient) {
			out.push({
				at: this.ambientAt,
				sound: this.ambient.pid,
				gain: 1,
				loop: true,
				fadeIn: 1,
				stop: this.end,
			});
		}
		if (this.blip) {
			for (const at of this.shows) {
				out.push({ at, sound: this.blip.pid, gain: this.blip.volume });
			}
		}
		if (this.retri) {
			out.push({
				at: this.retriAt,
				sound: this.retri.pid,
				gain: 1,
				fadeIn: 1,
				stop: this.end,
			});
		}
		return out;
	}

	private range(t: number): [number, boolean] {
		let at = this.glitchAt;
		if (t < at) return [0, false];
		for (let i = 0; i < GLITCH_STEPS.length; i++) {
			const step = GLITCH_STEPS[i];
			if (!step) continue;
			if (t < at + step[0]) return [step[1], i === GREY_STEP];
			at += step[0];
		}
		return [GLITCH_STEPS[GLITCH_STEPS.length - 1]?.[1] ?? 0, false];
	}

	frame(t: number, out: FxFrame) {
		if (t < this.t0) return;
		const [range, grey] = this.range(t);
		if (grey) {
			this.esc.saturation = 0;
			this.esc.contrast = -0.5;
			out.post.push(this.escStep);
		}
		if (range > 0) {
			this.glitch.glitchRange = range;
			out.post.push(this.glitchStep);
		}
	}

	private label(ctx: FxContext, i: number): Label | null {
		if (typeof document === "undefined") return null;
		if (this.labelH !== ctx.h) this.dropLabels(ctx);
		this.labelH = ctx.h;
		const hit = this.labels[i];
		if (hit) return hit;
		const text = this.texts[i];
		if (!text) return null;
		const canvas = document.createElement("canvas");
		const g = canvas.getContext("2d");
		if (!g) return null;
		g.font = `400 100px ${this.font}`;
		const m = g.measureText(text);
		const measured =
			(m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) / 100 || LINE;
		const byHeight = Math.floor(this.textBox[1] / LINE);
		const byWidth = Math.floor((this.textBox[0] * 100) / Math.max(1, m.width));
		const size = Math.max(1, Math.min(byHeight, byWidth, this.maxSize));
		const ppw = ctx.h / (2 * ctx.world.halfH);
		const base = size * this.unit * ppw;
		const sup = Math.max(1, MIN_PX / Math.max(1e-3, base));
		const px = base * sup;
		const font = `400 ${px}px ${this.font}`;
		g.font = font;
		const width = g.measureText(text).width;
		const line = Math.max(measured, LINE);
		const pad = 2 * Math.ceil(sup);
		canvas.width = Math.max(1, Math.ceil(width) + pad * 2);
		canvas.height = Math.max(1, Math.ceil(px * line) + pad * 2);
		g.font = font;
		g.fillStyle = "#fff";
		g.textBaseline = "middle";
		g.textAlign = "left";
		g.fillText(text, pad, canvas.height / 2);
		const gl = ctx.gl;
		const tex = gl.createTexture();
		if (!tex) return null;
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.texParameteri(
			gl.TEXTURE_2D,
			gl.TEXTURE_MIN_FILTER,
			gl.LINEAR_MIPMAP_LINEAR,
		);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.bindTexture(gl.TEXTURE_2D, null);
		const scale = ppw * sup;
		const label: Label = {
			tex: { tex, w: canvas.width, h: canvas.height, layers: 1, array: false },
			w: canvas.width / scale,
			h: canvas.height / scale,
		};
		this.labels[i] = label;
		return label;
	}

	private dropLabels(ctx: FxContext) {
		for (let i = 0; i < this.labels.length; i++) {
			const l = this.labels[i];
			if (l) ctx.gl.deleteTexture(l.tex.tex);
			this.labels[i] = null;
		}
	}

	over(ctx: FxContext, t: number) {
		if (t < this.t0) return;
		const panel = this.panel ? ctx.sprite(this.panel) : null;
		const u = this.unit;
		const tint = this.tint;
		for (let i = 0; i < this.shows.length; i++) {
			const at = this.shows[i] ?? 0;
			const gone = this.shows[i + 1] ?? this.hideAt;
			if (t < at || t >= gone + HIDE) continue;
			const a = t - at;
			const scale = outCubic(a / SHOW);
			let textA =
				a < SHOW ? 0 : a < SHOW + FLICKER ? 1 : a < SHOW + 2 * FLICKER ? 0 : 1;
			let imageA = 1;
			let y = 0;
			if (t >= gone) {
				const h = outCubic((t - gone) / HIDE);
				imageA = 1 - h;
				textA = 1 - h;
				y = -HIDE_DROP * h * u;
			}
			if (panel && scale > 0) {
				tint[3] = imageA;
				ctx.rect({
					x: 0,
					y,
					w: this.box[0] * u * scale,
					h: this.box[1] * u,
					tex: panel.tex,
					uv: panel.uv,
					color: tint,
				});
			}
			if (textA <= 0 || scale <= 0) continue;
			const label = this.label(ctx, i);
			if (!label) continue;
			const left = -0.5 * this.textBox[0] * u;
			tint[3] = textA;
			ctx.rect({
				x: (left + label.w / 2) * scale,
				y,
				w: label.w * scale,
				h: label.h,
				tex: label.tex,
				color: tint,
			});
		}
	}

	top(ctx: FxContext, t: number) {
		if (t < this.sceneAt) return;
		const a = clamp01((t - this.sceneAt) / BLACK_SCREEN);
		if (a <= 0) return;
		ctx.rect({
			x: 0,
			y: 0,
			w: 2 * ctx.world.halfW + 0.1,
			h: 2 * ctx.world.halfH + 0.1,
			color: [0, 0, 0, a],
		});
	}

	dispose(ctx: FxContext) {
		this.dropLabels(ctx);
	}
}
