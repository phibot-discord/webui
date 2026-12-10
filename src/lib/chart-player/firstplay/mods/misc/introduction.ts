import { num, pidOf } from "../../data";
import type {
	FxContext,
	FxMod,
	FxTexture,
	ModData,
	ModFactory,
	Rgba,
} from "../../engine";
import type { Clip, Curve } from "../../track";
import type { Lang } from "../../types";
import { type Box, canvasBox, colorOf, get, layout, Painter, vec } from "./ui";

const GUIDE_DELAY = 5;
const ENGLISH = 10;
const LANGUAGE: Record<Lang, number> = { en: 10, zh: 40, ja: 22 };
const LINE_EM = 1.5;
const ASCENT_EM = 0.88;
const CJK_STACK =
	'"Source Han Sans SC", "Noto Sans CJK SC", "PingFang SC", "Hiragino Sans", "Microsoft YaHei", system-ui, sans-serif';
const JA_STACK =
	'"Source Han Sans JP", "Noto Sans CJK JP", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Source Han Sans SC", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';

type Label = {
	fx: FxTexture;
	viewW: number;
	w: number;
	h: number;
	dx: number;
	dy: number;
};

type Node = {
	parent: number;
	path: string;
	active: boolean;
	activeCurve: Curve | null;
	channels: (Curve | null)[];
	xCurve: Curve | null;
	yCurve: Curve | null;
	base: Rgba;
	anchored: [number, number];
	box: Box;
	text: string | null;
	size: number;
	spacing: number;
	align: number;
	wrap: boolean;
	truncate: boolean;
	sprite: string | null;
	label: Label | null;
};

const CHANNELS = ["m_Color.r", "m_Color.g", "m_Color.b", "m_Color.a"];

function pick(t: unknown, code: number): string | null {
	const lang = num(get(t, "language"), -1);
	const text = get(t, "text");
	return lang === code && typeof text === "string" ? text : null;
}

export function translate(d: Record<string, unknown>, code: number): string {
	const cur = d.currentTraduction;
	const others = Array.isArray(d.otherTraductions) ? d.otherTraductions : [];
	for (const want of [code, ENGLISH]) {
		const hit =
			pick(cur, want) ??
			others.map((o) => pick(o, want)).find((s) => s !== null);
		if (hit) return hit;
	}
	const own = get(cur, "text");
	if (typeof own === "string") return own;
	return typeof d.m_Text === "string" ? d.m_Text : "";
}

function wide(ch: string): boolean {
	return (ch.codePointAt(0) ?? 0) >= 0x2e80;
}

function lastBreak(line: string): number {
	for (let i = line.length - 1; i > 0; i--) {
		const ch = line[i] ?? "";
		const prev = line[i - 1] ?? "";
		if (prev === " " || wide(ch) || wide(prev)) return i;
	}
	return -1;
}

export function wrapText(
	measure: (s: string) => number,
	text: string,
	max: number,
): string[] {
	const out: string[] = [];
	for (const para of text.split("\n")) {
		let line = "";
		for (const ch of para) {
			const next = line + ch;
			if (!line || measure(next) <= max + 0.5) {
				line = next;
				continue;
			}
			if (ch === " ") {
				out.push(line);
				line = "";
				continue;
			}
			const cut = lastBreak(next);
			if (cut > 0 && cut < next.length) {
				out.push(next.slice(0, cut).trimEnd());
				line = next.slice(cut).trimStart();
			} else {
				out.push(line);
				line = ch;
			}
		}
		out.push(line);
	}
	return out;
}

function collect(
	data: ModData,
	clip: Clip | null,
	go: string,
	parent: number,
	box: Box,
	code: number,
	out: Node[],
) {
	const path = data.path(go);
	const rt = data.transform(go);
	const own = layout(data, rt, box);
	const rtd = data.obj(rt)?.data;
	const text =
		data.component(go, "MultiLanguageText") ?? data.component(go, "Text");
	const image = data.component(go, "Image");
	const g = (text ?? image)?.[1].data;
	const font = get(g, "m_FontData");
	const align = num(get(font, "m_Alignment"), 0);
	const node: Node = {
		parent,
		path,
		active: !!num(data.obj(go)?.data.m_IsActive, 1),
		activeCurve: clip?.track(path, "m_IsActive") ?? null,
		channels: CHANNELS.map((a) => clip?.track(path, a) ?? null),
		xCurve: clip?.track(path, "m_AnchoredPosition.x") ?? null,
		yCurve: clip?.track(path, "m_AnchoredPosition.y") ?? null,
		base: colorOf(get(g, "m_Color"), [1, 1, 1, 1]),
		anchored: [
			vec(rtd?.m_AnchoredPosition, "x", 0),
			vec(rtd?.m_AnchoredPosition, "y", 0),
		],
		box: own,
		text: text ? translate(text[1].data, code) : null,
		size: num(get(font, "m_FontSize"), 14),
		spacing: num(get(font, "m_LineSpacing"), 1),
		align,
		wrap: num(get(font, "m_HorizontalOverflow"), 0) === 0,
		truncate: num(get(font, "m_VerticalOverflow"), 0) === 0,
		sprite: image && !text ? pidOf(image[1].data.m_Sprite) : null,
		label: null,
	};
	if (!g) node.base[3] = 0;
	const index = out.length;
	out.push(node);
	for (const c of data.children(go))
		collect(data, clip, c, index, own, code, out);
}

export const introduction: ModFactory = (data, env): FxMod => {
	const mb = data.script("IntroductionMod")?.[1].data;
	const canvasGo = data.gameObject(pidOf(get(mb, "introCanvas")));
	const animator = data.component(data.root, "Animator")?.[1].data;
	const controller = data.obj(pidOf(get(animator, "m_Controller")))?.data;
	const clips = get(controller, "m_AnimationClips");
	const clip = data.clip(pidOf(Array.isArray(clips) ? clips[0] : null));
	const code = LANGUAGE[env.lang] ?? ENGLISH;
	const family = env.lang === "ja" ? JA_STACK : CJK_STACK;
	const nodes: Node[] = [];
	let active = new Uint8Array(0);
	let unit = 0;
	let canvasW = 1920;
	let board: HTMLCanvasElement | null = null;
	let pen: CanvasRenderingContext2D | null = null;
	const paint = new Painter();
	const color: Rgba = [1, 1, 1, 1];

	const render = (ctx: FxContext, n: Node): Label | null => {
		const gl = ctx.gl;
		if (!pen || !board || n.text === null) return null;
		const s = ctx.w / canvasW;
		const px = n.size * s;
		const pitch = px * LINE_EM * n.spacing;
		pen.font = `${px}px ${family}`;
		const g = pen;
		const max = n.wrap ? n.box.w * s : Number.POSITIVE_INFINITY;
		let lines = wrapText((v) => g.measureText(v).width, n.text, max);
		if (n.truncate) {
			const fit = Math.max(1, Math.floor((n.box.h * s) / pitch + 1e-3));
			lines = lines.slice(0, fit);
		}
		const pad = Math.ceil(px * 0.3);
		const widths = lines.map((l) => g.measureText(l).width);
		const widest = Math.max(1, ...widths);
		const cw = Math.min(4096, Math.ceil(widest) + pad * 2);
		const ch = Math.min(4096, Math.ceil(pitch * lines.length) + pad * 2);
		board.width = cw;
		board.height = ch;
		g.clearRect(0, 0, cw, ch);
		g.font = `${px}px ${family}`;
		g.fillStyle = "#fff";
		g.textBaseline = "alphabetic";
		const col = n.align % 3;
		g.textAlign = col === 0 ? "left" : col === 1 ? "center" : "right";
		const x = col === 0 ? pad : col === 1 ? cw / 2 : cw - pad;
		lines.forEach((l, i) => {
			g.fillText(l, x, pad + pitch * i + px * ASCENT_EM);
		});
		const tex = gl.createTexture();
		if (!tex) return null;
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, board);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		const w = cw / s;
		const h = ch / s;
		const block = (pitch * lines.length) / s;
		const row = Math.floor(n.align / 3);
		const top =
			row === 0 ? n.box.h / 2 : row === 1 ? block / 2 : -n.box.h / 2 + block;
		const p = pad / s;
		const dx =
			col === 0
				? -n.box.w / 2 - p + w / 2
				: col === 1
					? 0
					: n.box.w / 2 + p - w / 2;
		return {
			fx: { tex, w: cw, h: ch, layers: 1, array: false },
			viewW: ctx.w,
			w,
			h,
			dx,
			dy: top + p - h / 2,
		};
	};

	return {
		setup(ctx: FxContext) {
			const canvas = canvasBox(
				data,
				canvasGo,
				ctx.world.halfW / ctx.world.halfH,
			);
			canvasW = canvas.w;
			unit = (2 * ctx.world.halfW) / Math.max(1e-6, canvas.w);
			nodes.length = 0;
			if (canvasGo) {
				for (const c of data.children(canvasGo)) {
					collect(data, clip, c, -1, canvas, code, nodes);
				}
			}
			active = new Uint8Array(nodes.length);
			if (typeof document !== "undefined") {
				board = document.createElement("canvas");
				pen = board.getContext("2d");
			}
		},
		frame() {},
		top(ctx: FxContext, t: number) {
			if (!clip) return;
			const ct = clip.time(t + GUIDE_DELAY);
			for (let i = 0; i < nodes.length; i++) {
				const n = nodes[i];
				if (!n) continue;
				const up = n.parent < 0 ? 1 : (active[n.parent] ?? 0);
				const own = n.activeCurve ? n.activeCurve.evaluate(ct) > 0.5 : n.active;
				active[i] = up && own ? 1 : 0;
				if (!active[i]) continue;
				for (let c = 0; c < 4; c++) {
					const curve = n.channels[c];
					color[c] = curve ? curve.evaluate(ct) : (n.base[c] ?? 1);
				}
				if (!(color[3] > 1e-4)) continue;
				const dx = n.xCurve ? n.xCurve.evaluate(ct) - n.anchored[0] : 0;
				const dy = n.yCurve ? n.yCurve.evaluate(ct) - n.anchored[1] : 0;
				if (n.text === null) {
					paint.at(
						ctx,
						(n.box.x + dx) * unit,
						(n.box.y + dy) * unit,
						n.box.w * unit,
						n.box.h * unit,
						color,
						n.sprite ? ctx.sprite(n.sprite) : null,
					);
					continue;
				}
				if (!n.text) continue;
				if (!n.label || n.label.viewW !== ctx.w) {
					if (n.label) ctx.gl.deleteTexture(n.label.fx.tex);
					n.label = render(ctx, n);
				}
				const l = n.label;
				if (!l) continue;
				paint.tex(
					ctx,
					l.fx,
					(n.box.x + dx + l.dx) * unit,
					(n.box.y + dy + l.dy) * unit,
					l.w * unit,
					l.h * unit,
					color,
				);
			}
		},
		dispose(ctx: FxContext) {
			for (const n of nodes) {
				if (n.label) ctx.gl.deleteTexture(n.label.fx.tex);
				n.label = null;
			}
			board = null;
			pen = null;
		},
	};
};
