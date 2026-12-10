import { num } from "../../data";
import type {
	FxContext,
	FxSprite,
	ModData,
	RectOptions,
	Rgba,
} from "../../engine";

export type Box = { x: number; y: number; w: number; h: number };

export function get(o: unknown, key: string): unknown {
	return o && typeof o === "object"
		? (o as Record<string, unknown>)[key]
		: undefined;
}

export function vec(o: unknown, key: string, d = 0): number {
	return num(get(o, key), d);
}

export function canvasBox(
	data: ModData,
	go: string | null,
	aspect: number,
): Box {
	const s = data.component(go, "CanvasScaler")?.[1].data;
	const rx = vec(s?.m_ReferenceResolution, "x", 1920) || 1920;
	const ry = vec(s?.m_ReferenceResolution, "y", 1080) || 1080;
	const w = aspect;
	const h = 1;
	let scale = h / ry;
	if (num(s?.m_UiScaleMode, 1) === 1) {
		const mode = num(s?.m_ScreenMatchMode, 0);
		if (mode === 1) scale = Math.min(w / rx, h / ry);
		else if (mode === 2) scale = Math.max(w / rx, h / ry);
		else {
			const m = Math.min(Math.max(num(s?.m_MatchWidthOrHeight, 0), 0), 1);
			scale = 2 ** (Math.log2(w / rx) * (1 - m) + Math.log2(h / ry) * m);
		}
	}
	return { x: 0, y: 0, w: w / scale, h: h / scale };
}

export function layout(data: ModData, rt: string | null, parent: Box): Box {
	const d = data.obj(rt)?.data;
	const a0x = vec(d?.m_AnchorMin, "x", 0.5);
	const a0y = vec(d?.m_AnchorMin, "y", 0.5);
	const a1x = vec(d?.m_AnchorMax, "x", 0.5);
	const a1y = vec(d?.m_AnchorMax, "y", 0.5);
	const px = vec(d?.m_Pivot, "x", 0.5);
	const py = vec(d?.m_Pivot, "y", 0.5);
	const w = parent.w * (a1x - a0x) + vec(d?.m_SizeDelta, "x", 0);
	const h = parent.h * (a1y - a0y) + vec(d?.m_SizeDelta, "y", 0);
	const ox =
		parent.x -
		parent.w / 2 +
		parent.w * (a0x + (a1x - a0x) * px) +
		vec(d?.m_AnchoredPosition, "x", 0);
	const oy =
		parent.y -
		parent.h / 2 +
		parent.h * (a0y + (a1y - a0y) * py) +
		vec(d?.m_AnchoredPosition, "y", 0);
	return { x: ox + (0.5 - px) * w, y: oy + (0.5 - py) * h, w, h };
}

export function colorOf(v: unknown, out: Rgba): Rgba {
	out[0] = vec(v, "r", 1);
	out[1] = vec(v, "g", 1);
	out[2] = vec(v, "b", 1);
	out[3] = vec(v, "a", 1);
	return out;
}

export class Painter {
	private readonly color: Rgba = [1, 1, 1, 1];
	private readonly uv: [number, number, number, number] = [0, 0, 1, 1];
	private readonly o: RectOptions = {
		x: 0,
		y: 0,
		w: 0,
		h: 0,
		color: this.color,
		tex: null,
		uv: this.uv,
		blend: "alpha",
	};

	box(
		ctx: FxContext,
		b: Box,
		k: number,
		c: Rgba,
		sprite: FxSprite | null,
		dx = 0,
	) {
		this.at(ctx, (b.x + dx) * k, b.y * k, b.w * k, b.h * k, c, sprite);
	}

	at(
		ctx: FxContext,
		x: number,
		y: number,
		w: number,
		h: number,
		c: Rgba,
		sprite: FxSprite | null,
	) {
		if (!(c[3] > 0) || !(w > 0) || !(h > 0)) return;
		const o = this.o;
		o.x = x;
		o.y = y;
		o.w = w;
		o.h = h;
		this.color[0] = c[0];
		this.color[1] = c[1];
		this.color[2] = c[2];
		this.color[3] = Math.min(c[3], 1);
		const uv = sprite?.uv;
		this.uv[0] = uv ? uv[0] : 0;
		this.uv[1] = uv ? uv[1] : 0;
		this.uv[2] = uv ? uv[2] : 1;
		this.uv[3] = uv ? uv[3] : 1;
		o.tex = sprite ? sprite.tex : null;
		ctx.rect(o);
	}

	tex(
		ctx: FxContext,
		tex: RectOptions["tex"],
		x: number,
		y: number,
		w: number,
		h: number,
		c: Rgba,
	) {
		if (!(c[3] > 0) || !tex) return;
		const o = this.o;
		o.x = x;
		o.y = y;
		o.w = w;
		o.h = h;
		this.color[0] = c[0];
		this.color[1] = c[1];
		this.color[2] = c[2];
		this.color[3] = Math.min(c[3], 1);
		this.uv[0] = 0;
		this.uv[1] = 0;
		this.uv[2] = 1;
		this.uv[3] = 1;
		o.tex = tex;
		ctx.rect(o);
	}
}
