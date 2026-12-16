import { flushSync } from "react-dom";
import { stripLocale } from "@/lib/locale-path";

export const DURATION = 400;
export const MIN_REVERSE = 160;
export const GHOST_MS = 140;
export const DISSOLVE_MS = 160;
export const GHOST_LIMIT = 2500;
export const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

const WAIT_MS = 320;
const REBUILD_MS = 50;
const HIDE = "data-shared-hidden";
const TRIPS = 12;

export type Corners = [number, number, number, number];
export type Rect = { x: number; y: number; w: number; h: number };
export type Box = Rect & { radius: Corners };
export type Trip = {
	list: string;
	detail: string;
	href: string;
	index: number;
	scroll: [number, number];
	length: number;
};

export function cornerLength(raw: string, basis: number): number {
	const first = raw.trim().split(/\s+/)[0] ?? "";
	const n = Number.parseFloat(first);
	if (!Number.isFinite(n) || n <= 0) return 0;
	return first.endsWith("%") ? (n * basis) / 100 : n;
}

function room(side: number, sum: number): number {
	return sum > 0 ? Math.max(0, side) / sum : Number.POSITIVE_INFINITY;
}

export function usedRadius(radius: Corners, w: number, h: number): Corners {
	const [tl, tr, br, bl] = radius;
	const f = Math.min(
		1,
		room(w, tl + tr),
		room(w, bl + br),
		room(h, tl + bl),
		room(h, tr + br),
	);
	return f < 1 ? [tl * f, tr * f, br * f, bl * f] : [tl, tr, br, bl];
}

function mix(a: number, b: number, t: number): number {
	return a + (b - a) * t;
}

export function lerpBox(a: Box, b: Box, t: number): Box {
	return {
		x: mix(a.x, b.x, t),
		y: mix(a.y, b.y, t),
		w: mix(a.w, b.w, t),
		h: mix(a.h, b.h, t),
		radius: [
			mix(a.radius[0], b.radius[0], t),
			mix(a.radius[1], b.radius[1], t),
			mix(a.radius[2], b.radius[2], t),
			mix(a.radius[3], b.radius[3], t),
		],
	};
}

export function intersect(a: Rect, b: Rect): Rect | undefined {
	const x = Math.max(a.x, b.x);
	const y = Math.max(a.y, b.y);
	const right = Math.min(a.x + a.w, b.x + b.w);
	const bottom = Math.min(a.y + a.h, b.y + b.h);
	return right > x && bottom > y
		? { x, y, w: right - x, h: bottom - y }
		: undefined;
}

export function onScreen(rect: Rect, vw: number, vh: number): boolean {
	return Boolean(intersect(rect, { x: 0, y: 0, w: vw, h: vh }));
}

export function cardSized(rect: Rect, vh: number): boolean {
	return rect.w > 0 && rect.h > 0 && rect.h <= vh * 0.9;
}

export function sameBox(a: Box | undefined, b: Box, eps = 0.5): boolean {
	if (!a) return false;
	return (
		Math.abs(a.x - b.x) <= eps &&
		Math.abs(a.y - b.y) <= eps &&
		Math.abs(a.w - b.w) <= eps &&
		Math.abs(a.h - b.h) <= eps &&
		a.radius.every((r, i) => Math.abs(r - (b.radius[i] ?? 0)) <= eps)
	);
}

function px(n: number): string {
	return `${Math.round(n * 100) / 100}px`;
}

export function boxFrame(box: Box, background?: string): Keyframe {
	const [a, b, c, d] = box.radius;
	return {
		left: px(box.x),
		top: px(box.y),
		width: px(box.w),
		height: px(box.h),
		borderRadius: `${px(a)} ${px(b)} ${px(c)} ${px(d)}`,
		...(background ? { backgroundColor: background } : {}),
	};
}

export function reverseDuration(elapsed: number): number {
	if (!Number.isFinite(elapsed)) return DURATION;
	return Math.round(Math.min(DURATION, Math.max(MIN_REVERSE, elapsed)));
}

export function fades(duration: number) {
	return {
		from: { delay: 0, duration: Math.round(duration * 0.35) },
		to: {
			delay: Math.round(duration * 0.15),
			duration: Math.round(duration * 0.45),
		},
		incoming: {
			delay: Math.round(duration * 0.1),
			duration: Math.round(duration * 0.5),
		},
	};
}

export function alphaOf(color: string): number {
	const c = color.trim().toLowerCase();
	if (!c || c === "transparent") return 0;
	const fn = /^[a-z-]+\((.*)\)$/.exec(c);
	if (!fn) return 1;
	const body = fn[1] ?? "";
	const slash = body.split("/");
	const comma = body.split(",");
	const raw =
		slash.length > 1 ? slash[1] : comma.length === 4 ? comma[3] : undefined;
	if (raw === undefined) return 1;
	const v = Number.parseFloat(raw);
	if (!Number.isFinite(v)) return 1;
	return raw.trim().endsWith("%") ? v / 100 : v;
}

export function firstOpaque(
	colors: readonly string[],
	fallback = "transparent",
): string {
	return colors.find((c) => alphaOf(c) > 0) ?? fallback;
}

export function normalizeText(text: string): string {
	return text.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

export function isSongPath(path: string): boolean {
	const bare = stripLocale(path.split(/[?#]/)[0] ?? "");
	return /^\/songs\/[^/]+\/?$/.test(bare);
}

export function urlKey(href: string, base = "https://phibot.invalid"): string {
	try {
		const url = new URL(href, base);
		return `${url.pathname}${url.search}`;
	} catch {
		return href;
	}
}

export function matchTrip(
	trips: readonly Trip[],
	from: string,
	to: string,
): { trip: Trip; back: boolean } | undefined {
	for (const trip of trips) {
		if (trip.detail === from && trip.list === to) return { trip, back: true };
		if (trip.list === from && trip.detail === to) return { trip, back: false };
	}
	return undefined;
}

function pathOf(href: string): string {
	return urlKey(href).split("?")[0] ?? "";
}

export function backInstead(
	trip: Trip | undefined,
	target: string,
	here: string,
	previous: string | null | undefined,
	length: number,
): boolean {
	if (!trip?.detail || trip.detail !== here) return false;
	if (pathOf(trip.list) !== pathOf(target)) return false;
	if (previous !== undefined) {
		return previous !== null && urlKey(previous) === trip.list;
	}
	return length === trip.length;
}

type Closest<T> = { closest(selector: string): T | null };

export function pickSource<T extends Closest<T>>(
	anchor: T,
	song: boolean,
): T | null {
	const card = anchor.closest("[data-shared-card]");
	if (card) return card;
	if (!song || anchor.closest("dialog, [popover], .topbar")) return null;
	return anchor.closest("tr, li, article") ?? anchor;
}

const now = () =>
	typeof performance === "undefined" ? Date.now() : performance.now();

function canPopover(): boolean {
	return (
		typeof HTMLElement !== "undefined" && "popover" in HTMLElement.prototype
	);
}

function motionOk(): boolean {
	if (typeof window === "undefined" || typeof document === "undefined") {
		return false;
	}
	if (document.hidden) return false;
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
		return false;
	}
	return (
		typeof Element.prototype.animate === "function" &&
		typeof KeyframeEffect !== "undefined" &&
		typeof KeyframeEffect.prototype.setKeyframes === "function"
	);
}

function viewport(): Rect {
	const root = document.documentElement;
	return {
		x: 0,
		y: 0,
		w: root.clientWidth || window.innerWidth,
		h: root.clientHeight || window.innerHeight,
	};
}

function rectOf(el: Element): Rect {
	const r = el.getBoundingClientRect();
	return { x: r.left, y: r.top, w: r.width, h: r.height };
}

function near(a: Rect, b: Rect, eps: number): boolean {
	return (
		Math.abs(a.x - b.x) <= eps &&
		Math.abs(a.y - b.y) <= eps &&
		Math.abs(a.w - b.w) <= eps &&
		Math.abs(a.h - b.h) <= eps
	);
}

function ownCorners(el: Element, rect: Rect): Corners {
	const cs = getComputedStyle(el);
	return [
		cornerLength(cs.borderTopLeftRadius, rect.w),
		cornerLength(cs.borderTopRightRadius, rect.w),
		cornerLength(cs.borderBottomRightRadius, rect.w),
		cornerLength(cs.borderBottomLeftRadius, rect.w),
	];
}

function clips(el: Element): boolean {
	const cs = getComputedStyle(el);
	return cs.overflowX !== "visible" || cs.overflowY !== "visible";
}

function cornersOf(el: Element, rect: Rect): Corners {
	const own = ownCorners(el, rect);
	if (own.some((r) => r > 0)) return usedRadius(own, rect.w, rect.h);
	let up = el.parentElement;
	for (let i = 0; up && i < 4; i++, up = up.parentElement) {
		const frame = rectOf(up);
		if (!near(frame, rect, 1.5)) break;
		const corners = ownCorners(up, frame);
		if (corners.some((r) => r > 0) && clips(up)) {
			return usedRadius(corners, rect.w, rect.h);
		}
	}
	return [0, 0, 0, 0];
}

function visibleRect(el: Element, frame: Rect, screen: boolean): Rect {
	let r: Rect | undefined = frame;
	for (
		let up = el.parentElement;
		r && up && up !== document.body && up !== document.documentElement;
		up = up.parentElement
	) {
		if (clips(up)) r = intersect(r, rectOf(up));
	}
	if (r && screen) r = intersect(r, viewport());
	return r ?? frame;
}

function measure(el: Element, clip: boolean, screen: boolean) {
	const frame = rectOf(el);
	const seen = clip ? visibleRect(el, frame, screen) : frame;
	return { frame, box: { ...seen, radius: cornersOf(el, frame) } as Box };
}

function backgroundOf(el: Element): string {
	const colors: string[] = [];
	for (let n: Element | null = el; n; n = n.parentElement) {
		colors.push(getComputedStyle(n).backgroundColor);
	}
	return firstOpaque(colors, "transparent");
}

function fontSize(el: Element): number {
	return Number.parseFloat(getComputedStyle(el).fontSize) || 16;
}

function textRect(el: Element): Rect {
	const range = document.createRange();
	range.selectNodeContents(el);
	const r = range.getBoundingClientRect();
	return r.width > 0 && r.height > 0
		? { x: r.left, y: r.top, w: r.width, h: r.height }
		: rectOf(el);
}

function pathTo(root: Element, node: Element): number[] | undefined {
	const path: number[] = [];
	for (let n: Element | null = node; n && n !== root; n = n.parentElement) {
		const parent: Element | null = n.parentElement;
		if (!parent) return undefined;
		path.push(Array.prototype.indexOf.call(parent.children, n));
	}
	return path.reverse();
}

function follow(root: Element, path: number[] | undefined): Element | null {
	if (!path) return null;
	let n: Element | null = root;
	for (const i of path) n = n?.children[i] ?? null;
	return n;
}

const STRIP = [
	"id",
	"name",
	"for",
	"form",
	"autofocus",
	"data-shared-card",
	"data-shared-hero",
	"data-shared-part",
	"data-shared-back",
];

function scrub(root: Element, eager: boolean) {
	for (const n of [root, ...root.querySelectorAll("*")]) {
		for (const a of STRIP) n.removeAttribute(a);
		if (n instanceof HTMLMediaElement) {
			n.removeAttribute("autoplay");
			n.preload = "none";
		} else if (n instanceof HTMLImageElement) {
			n.decoding = "sync";
			if (eager) n.removeAttribute("loading");
		}
	}
	for (const n of root.querySelectorAll("script, iframe, object, embed")) {
		n.remove();
	}
}

function paintCanvases(el: Element, copy: Element) {
	const from = el.querySelectorAll("canvas");
	if (!from.length) return;
	const to = copy.querySelectorAll("canvas");
	from.forEach((canvas, i) => {
		const twin = to[i];
		if (!twin || !canvas.width || !canvas.height) return;
		try {
			twin.getContext("2d")?.drawImage(canvas, 0, 0);
		} catch {}
	});
}

function chain(el: Element, copy: Node): Node {
	let node = copy;
	for (
		let up = el.parentElement;
		up && up !== document.body && up !== document.documentElement;
		up = up.parentElement
	) {
		const twin = up.cloneNode(false) as Element;
		for (const a of STRIP) twin.removeAttribute(a);
		twin.removeAttribute(HIDE);
		if (twin instanceof HTMLElement || twin instanceof SVGElement) {
			twin.style.setProperty("display", "contents", "important");
		}
		twin.append(node);
		node = twin;
	}
	return node;
}

function pin(copy: Element, el: Element, frame: Rect, clear: boolean) {
	if (!(copy instanceof HTMLElement || copy instanceof SVGElement)) return;
	const set = (k: string, v: string) =>
		copy.style.setProperty(k, v, "important");
	set("position", "relative");
	set("inset", "auto");
	set("margin", "0");
	set("width", px(frame.w));
	set("height", px(frame.h));
	set("min-width", "0");
	set("min-height", "0");
	set("max-width", "none");
	set("max-height", "none");
	set("box-sizing", "border-box");
	set("transform", "none");
	set("translate", "none");
	set("scale", "none");
	set("rotate", "none");
	set("visibility", "visible");
	set("opacity", "1");
	set("transition", "none");
	set("animation", "none");
	set("float", "none");
	if (clear) {
		set("background", "transparent");
		set("box-shadow", "none");
	}
	if (
		el instanceof HTMLTableRowElement &&
		copy instanceof HTMLTableRowElement
	) {
		Array.from(el.cells).forEach((cell, i) => {
			const twin = copy.cells[i];
			if (!twin) return;
			const w = px(cell.getBoundingClientRect().width);
			twin.style.setProperty("width", w, "important");
			twin.style.setProperty("min-width", w, "important");
			twin.style.setProperty("max-width", w, "important");
			twin.style.setProperty("box-sizing", "border-box", "important");
		});
	}
}

function place(el: HTMLElement, x: number, y: number, w: number, h: number) {
	el.style.left = px(x);
	el.style.top = px(y);
	el.style.width = px(w);
	el.style.height = px(h);
}

type Layer = { node: HTMLElement; twins: Map<Element, Element> };

function layerOf(
	el: Element,
	frame: Rect,
	at: { x: number; y: number },
	parts: readonly (Element | null | undefined)[],
	opts: { clear: boolean; eager: boolean },
): Layer | undefined {
	if (el.getElementsByTagName("*").length > GHOST_LIMIT) return undefined;
	const node = document.createElement("div");
	node.className = "se-layer";
	place(node, frame.x - at.x, frame.y - at.y, frame.w, frame.h);
	const copy = el.cloneNode(true) as Element;
	copy.removeAttribute(HIDE);
	paintCanvases(el, copy);
	const twins = new Map<Element, Element>();
	for (const part of parts) {
		if (!part || !el.contains(part)) continue;
		const twin = follow(copy, pathTo(el, part));
		if (!twin) continue;
		twin.setAttribute(HIDE, "");
		twins.set(part, twin);
	}
	scrub(copy, opts.eager);
	pin(copy, el, frame, opts.clear);
	node.append(chain(el, copy));
	return { node, twins };
}

function topbarBottom(): number {
	const bar = document.querySelector(".topbar");
	if (!bar) return 0;
	const r = bar.getBoundingClientRect();
	return r.top <= 0.5 && r.bottom > 0 ? r.bottom : 0;
}

function ghostOf(
	view: Element,
	underBar: boolean,
	scrimOnly: boolean,
): HTMLElement | undefined {
	if (view.getElementsByTagName("*").length > GHOST_LIMIT) return undefined;
	const frame = rectOf(view);
	if (frame.w <= 0 || frame.h <= 0) return undefined;
	const wrap = document.createElement("div");
	wrap.className = "se-ghost";
	if (view instanceof HTMLDialogElement) {
		const scrim = getComputedStyle(view, "::backdrop").backgroundColor;
		if (alphaOf(scrim) > 0) {
			const back = document.createElement("div");
			back.className = "se-scrim";
			back.style.backgroundColor = scrim;
			wrap.append(back);
		}
	}
	if (scrimOnly) return wrap.firstChild ? wrap : undefined;
	const layer = layerOf(view, frame, { x: 0, y: 0 }, [], {
		clear: false,
		eager: false,
	});
	if (!layer) return undefined;
	const { node } = layer;
	node.style.backgroundColor = backgroundOf(view);
	if (underBar) {
		const top = topbarBottom() - frame.y;
		if (top > 0) node.style.clipPath = `inset(${px(top)} 0 0 0)`;
	}
	wrap.append(node);
	return wrap;
}

function sameImage(a: Element, b: Element): boolean {
	if (!(a instanceof HTMLImageElement && b instanceof HTMLImageElement)) {
		return false;
	}
	const one = a.currentSrc || a.src;
	const two = b.currentSrc || b.src;
	return Boolean(one) && one === two;
}

function imageIn(el: Element | null | undefined): HTMLImageElement | null {
	if (!el) return null;
	if (el instanceof HTMLImageElement) return el;
	return el.querySelector("img");
}

let active: Flight | undefined;

type Spec = {
	source: Element;
	clip: boolean;
	title?: Element | null;
	art?: Element | null;
	ghost?: Element | null;
	underBar?: boolean;
	find: () => Element | null | undefined;
	screen?: (el: Element) => boolean;
	incoming?: (target: Element) => Element | null | undefined;
	titleOf?: (target: Element) => Element | null;
	artOf?: (target: Element) => Element | null;
	image?: boolean;
	onLand?: () => void;
};

type Carry = { box: Box; background: string; duration: number };

type Words = {
	copy: Node;
	frame: Rect;
	text: Rect;
	size: number;
	words: string;
};

type Part = {
	node: HTMLElement;
	anim?: Animation;
	end: Element;
	start: Keyframe;
	frame: (end: Element) => Keyframe;
};

function wordsOf(el: Element): Words | undefined {
	const words = normalizeText(el.textContent ?? "");
	if (!words) return undefined;
	const frame = rectOf(el);
	if (frame.w <= 0 || frame.h <= 0) return undefined;
	const copy = el.cloneNode(true) as Element;
	copy.removeAttribute(HIDE);
	scrub(copy, true);
	pin(copy, el, frame, true);
	return {
		copy: chain(el, copy),
		frame,
		text: textRect(el),
		size: fontSize(el),
		words,
	};
}

function wordsAt(end: Words | Rect, big: Words, size: number): Keyframe {
	const text = "text" in end ? end.text : end;
	const s = size / big.size;
	const dx = big.text.x - big.frame.x;
	const dy = big.text.y - big.frame.y;
	return {
		transform: `translate(${px(text.x - dx * s)}, ${px(text.y - dy * s)}) scale(${Math.round(s * 10000) / 10000})`,
	};
}

function artImage(img: HTMLImageElement): HTMLImageElement {
	const copy = img.cloneNode(false) as HTMLImageElement;
	scrub(copy, true);
	copy.removeAttribute(HIDE);
	copy.removeAttribute("style");
	copy.removeAttribute("class");
	copy.removeAttribute("srcset");
	copy.removeAttribute("sizes");
	copy.src = img.currentSrc || img.src;
	copy.className = "se-image";
	copy.alt = "";
	return copy;
}

function partBox(end: Element): Keyframe {
	const f = rectOf(end);
	return boxFrame({ ...f, radius: cornersOf(end, f) });
}

class Flight {
	readonly spec: Spec;
	readonly overlay: HTMLElement;
	readonly shell: HTMLElement;
	readonly hidden = new Set<Element>();
	readonly own: Animation[] = [];
	readonly page: Animation[] = [];
	readonly parts: Part[] = [];
	readonly from: Box;
	readonly fromBg: string;
	readonly duration: number;
	readonly born = now();
	readonly titleFrom?: Words;
	readonly artFrom?: { box: Box; img: HTMLImageElement };
	fromLayer?: Layer;
	ghost?: HTMLElement;
	target?: Element;
	to?: Box;
	toBg = "";
	toLayer?: HTMLElement;
	toFade?: Animation;
	incoming?: Element;
	anim?: Animation;
	watcher?: MutationObserver;
	stale = false;
	builtAt = 0;
	raf = 0;
	timer = 0;
	over = false;

	constructor(spec: Spec, carry?: Carry) {
		this.spec = spec;
		const screen = spec.screen?.(spec.source) ?? false;
		const src = measure(spec.source, spec.clip, screen);
		this.from = carry?.box ?? src.box;
		this.fromBg = carry?.background ?? backgroundOf(spec.source);
		this.duration = carry?.duration ?? DURATION;
		if (spec.title) this.titleFrom = wordsOf(spec.title);
		const artImg = imageIn(spec.art);
		if (spec.art && artImg) {
			const frame = rectOf(spec.art);
			if (frame.w > 0 && frame.h > 0) {
				this.artFrom = {
					box: { ...frame, radius: cornersOf(spec.art, frame) },
					img: artImage(artImg),
				};
			}
		}
		this.hide(spec.source);
		this.overlay = document.createElement("div");
		this.overlay.className = "se-overlay";
		this.overlay.setAttribute("aria-hidden", "true");
		this.overlay.setAttribute("inert", "");
		if (canPopover()) this.overlay.setAttribute("popover", "manual");
		if (spec.ghost) {
			this.ghost = ghostOf(
				spec.ghost,
				spec.underBar ?? false,
				spec.ghost === spec.source,
			);
			if (this.ghost) this.overlay.append(this.ghost);
		}
		this.shell = document.createElement("div");
		this.shell.className = "se-shell";
		this.paint(this.from, this.fromBg);
		this.fromLayer = layerOf(
			spec.source,
			src.frame,
			carry ? src.frame : this.from,
			[this.titleFrom ? spec.title : null, this.artFrom ? spec.art : null],
			{ clear: true, eager: true },
		);
		if (this.fromLayer) this.shell.append(this.fromLayer.node);
		this.overlay.append(this.shell);
		document.body.append(this.overlay);
		this.raise();
	}

	paint(box: Box, background: string) {
		const f = boxFrame(box, background);
		const s = this.shell.style;
		s.left = String(f.left);
		s.top = String(f.top);
		s.width = String(f.width);
		s.height = String(f.height);
		s.borderRadius = String(f.borderRadius);
		s.backgroundColor = background;
	}

	raise() {
		if (!this.overlay.hasAttribute("popover")) return;
		try {
			if (this.overlay.matches(":popover-open")) this.overlay.hidePopover();
			this.overlay.showPopover();
		} catch {}
	}

	hide(el: Element | null | undefined) {
		if (!el || this.hidden.has(el)) return;
		this.hidden.add(el);
		const focus = document.activeElement;
		const keep = focus && focus !== document.body && el.contains(focus);
		el.setAttribute(HIDE, keep ? "focus" : "");
	}

	elapsed(): number {
		const t = this.anim?.currentTime;
		return typeof t === "number" ? t : 0;
	}

	current(): Carry {
		const r = rectOf(this.shell);
		const cs = getComputedStyle(this.shell);
		return {
			box: {
				...r,
				radius: [
					cornerLength(cs.borderTopLeftRadius, r.w),
					cornerLength(cs.borderTopRightRadius, r.w),
					cornerLength(cs.borderBottomRightRadius, r.w),
					cornerLength(cs.borderBottomLeftRadius, r.w),
				],
			},
			background: cs.backgroundColor,
			duration: reverseDuration(this.elapsed()),
		};
	}

	launch() {
		if (this.over) return;
		active = this;
		window.clearTimeout(this.timer);
		this.timer = window.setTimeout(
			() => this.land(),
			WAIT_MS + this.duration + 2000,
		);
		this.tick();
	}

	tick() {
		if (this.over) return;
		if (this.anim?.playState === "finished") {
			this.land();
			return;
		}
		try {
			const found = this.spec.find() ?? undefined;
			const el = found?.isConnected ? found : undefined;
			if (!this.anim) {
				if (el) this.begin(el);
				else if (now() - this.born > WAIT_MS) {
					this.dissolve();
					return;
				}
			} else if (el && el !== this.target) {
				this.swap(el);
			} else if (this.target?.isConnected) {
				if (this.stale && now() - this.builtAt >= REBUILD_MS) this.refresh();
				this.retarget(false);
			}
		} catch {
			this.land();
			return;
		}
		this.raf = requestAnimationFrame(() => this.tick());
	}

	screen(el: Element): boolean {
		return this.spec.screen?.(el) ?? false;
	}

	measureEnd(el: Element) {
		const screen = this.screen(el);
		return measure(el, this.spec.clip || screen, screen);
	}

	titleTarget(target: Element): Element | null {
		if (!this.titleFrom) return null;
		const el =
			(target.matches("[data-shared-part='title']")
				? target
				: target.querySelector("[data-shared-part='title']")) ??
			this.spec.titleOf?.(target) ??
			null;
		if (!el || normalizeText(el.textContent ?? "") !== this.titleFrom.words) {
			return null;
		}
		return el;
	}

	artTarget(target: Element): Element | null {
		if (!this.artFrom) return null;
		return (
			target.querySelector("[data-shared-part='art']") ??
			this.spec.artOf?.(target) ??
			null
		);
	}

	begin(target: Element) {
		const { frame, box } = this.measureEnd(target);
		this.target = target;
		this.to = box;
		this.toBg = backgroundOf(target);
		this.hide(target);
		const t = fades(this.duration);
		const title = this.titleTarget(target);
		const art = this.artTarget(target);
		if (this.spec.image && sameImage(this.spec.source, target)) {
			this.fromLayer?.node.remove();
			this.fromLayer = undefined;
			this.shell.append(artImage(target as HTMLImageElement));
		} else {
			const twins = this.fromLayer?.twins;
			if (twins && this.spec.title && !title) {
				twins.get(this.spec.title)?.removeAttribute(HIDE);
			}
			if (twins && this.spec.art && !art) {
				twins.get(this.spec.art)?.removeAttribute(HIDE);
			}
			if (this.fromLayer) {
				this.own.push(
					this.fromLayer.node.animate([{ opacity: 1 }, { opacity: 0 }], {
						...t.from,
						easing: "linear",
						fill: "both",
					}),
				);
			}
			this.buildTo(target, frame, box);
			this.watch(target);
			if (title) this.addTitle(title);
			if (art) this.addArt(art);
		}
		this.fadeIncoming(target);
		if (this.ghost) {
			this.own.push(
				this.ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
					duration: Math.min(GHOST_MS, this.duration),
					easing: "cubic-bezier(0.4, 0, 1, 1)",
					fill: "both",
				}),
			);
		}
		const anim = this.shell.animate(
			[boxFrame(this.from, this.fromBg), boxFrame(box, this.toBg)],
			{ duration: this.duration, easing: EASE, fill: "both" },
		);
		this.anim = anim;
		anim.onfinish = () => this.land();
		anim.oncancel = () => this.land();
		for (const part of this.parts) {
			part.anim = part.node.animate([part.start, part.frame(part.end)], {
				duration: this.duration,
				easing: EASE,
				fill: "both",
			});
			this.own.push(part.anim);
		}
	}

	watch(target: Element) {
		this.watcher?.disconnect();
		this.watcher = new MutationObserver(() => {
			this.stale = true;
		});
		this.watcher.observe(target, {
			childList: true,
			characterData: true,
			subtree: true,
		});
	}

	refresh() {
		const el = this.target;
		if (!el) return;
		const { frame, box } = this.measureEnd(el);
		this.buildTo(el, frame, box);
		for (const part of this.parts) {
			const next = part.node.classList.contains("se-art")
				? this.artTarget(el)
				: this.titleTarget(el);
			if (next) part.end = next;
		}
	}

	buildTo(target: Element, frame: Rect, box: Box) {
		this.stale = false;
		this.builtAt = now();
		const layer = layerOf(
			target,
			frame,
			box,
			[this.titleTarget(target), this.artTarget(target)],
			{ clear: true, eager: true },
		);
		const old = this.toLayer;
		this.toLayer = layer?.node;
		if (old && layer) old.replaceWith(layer.node);
		else if (old) old.remove();
		else if (layer) this.shell.append(layer.node);
		this.toFade?.cancel();
		this.toFade = undefined;
		if (!layer) return;
		const t = fades(this.duration);
		const fade = layer.node.animate([{ opacity: 0 }, { opacity: 1 }], {
			...t.to,
			easing: "linear",
			fill: "both",
		});
		if (this.anim) fade.currentTime = this.elapsed();
		this.toFade = fade;
	}

	addTitle(end: Element) {
		const from = this.titleFrom;
		const to = wordsOf(end);
		if (!from || !to) return;
		const big = to.size >= from.size ? to : from;
		const node = document.createElement("div");
		node.className = "se-part";
		node.style.width = px(big.frame.w);
		node.append(big === to ? to.copy : from.copy);
		this.overlay.append(node);
		this.parts.push({
			node,
			end,
			start: wordsAt(from, big, from.size),
			frame: (el) => wordsAt(textRect(el), big, fontSize(el)),
		});
	}

	addArt(end: Element) {
		const from = this.artFrom;
		if (!from) return;
		const ready = imageIn(end);
		const img =
			ready?.complete && ready.naturalWidth > 0 ? artImage(ready) : from.img;
		const node = document.createElement("div");
		node.className = "se-part se-art";
		node.append(img);
		this.overlay.append(node);
		this.parts.push({ node, end, start: boxFrame(from.box), frame: partBox });
	}

	fadeIncoming(target: Element) {
		const view = this.spec.incoming?.(target) ?? undefined;
		if (!view || view === this.incoming) return;
		this.incoming = view;
		const t = fades(this.duration);
		const opts: KeyframeAnimationOptions = {
			...t.incoming,
			easing: "linear",
			fill: "backwards",
		};
		const at = this.elapsed();
		if (!this.hidden.has(view)) {
			const anim = view.animate([{ opacity: 0 }, { opacity: 1 }], opts);
			anim.currentTime = at;
			this.page.push(anim);
		}
		if (view instanceof HTMLDialogElement) {
			try {
				const back = view.animate([{ opacity: 0 }, { opacity: 1 }], {
					...opts,
					pseudoElement: "::backdrop",
				});
				back.currentTime = at;
				this.page.push(back);
			} catch {}
		}
	}

	swap(el: Element) {
		const prev = this.target;
		if (prev) {
			this.hidden.delete(prev);
			prev.removeAttribute(HIDE);
		}
		this.target = el;
		this.hide(el);
		if (this.toLayer || !this.spec.image) {
			this.refresh();
			this.watch(el);
		}
		this.fadeIncoming(el);
		this.retarget(true);
	}

	retarget(force: boolean) {
		const el = this.target;
		const anim = this.anim;
		if (!el || !anim) return;
		const { frame, box } = this.measureEnd(el);
		const bg = backgroundOf(el);
		if (force || !sameBox(this.to, box) || bg !== this.toBg) {
			this.to = box;
			this.toBg = bg;
			(anim.effect as KeyframeEffect | null)?.setKeyframes([
				boxFrame(this.from, this.fromBg),
				boxFrame(box, bg),
			]);
			if (this.toLayer) {
				place(this.toLayer, frame.x - box.x, frame.y - box.y, frame.w, frame.h);
			}
		}
		for (const part of this.parts) {
			if (!part.anim || !part.end.isConnected) continue;
			(part.anim.effect as KeyframeEffect | null)?.setKeyframes([
				part.start,
				part.frame(part.end),
			]);
		}
	}

	dissolve() {
		if (this.over || this.anim) return;
		const nodes: HTMLElement[] = [this.shell];
		if (this.ghost) nodes.push(this.ghost);
		let last: Animation | undefined;
		for (const node of nodes) {
			last = node.animate([{ opacity: 1 }, { opacity: 0 }], {
				duration: DISSOLVE_MS,
				easing: "linear",
				fill: "both",
			});
			this.own.push(last);
		}
		this.anim = last;
		if (last) {
			last.onfinish = () => this.land();
			last.oncancel = () => this.land();
		} else this.land();
	}

	land() {
		if (this.over) return;
		this.over = true;
		this.watcher?.disconnect();
		cancelAnimationFrame(this.raf);
		window.clearTimeout(this.timer);
		for (const el of this.hidden) el.removeAttribute(HIDE);
		this.hidden.clear();
		for (const anim of this.page) anim.cancel();
		this.page.length = 0;
		try {
			if (this.overlay.matches(":popover-open")) this.overlay.hidePopover();
		} catch {}
		this.overlay.remove();
		if (active === this) active = undefined;
		this.spec.onLand?.();
	}
}

function settle(): Carry | undefined {
	const prev = active;
	if (!prev) return undefined;
	const carry = prev.anim && prev.target ? prev.current() : undefined;
	prev.land();
	return carry;
}

export function stopSharedFlight() {
	active?.land();
}

function fly(spec: Spec, launch: boolean): Flight | undefined {
	const carry = settle();
	let flight: Flight | undefined;
	try {
		flight = new Flight(spec, carry);
		active = flight;
		if (launch) flight.launch();
		return flight;
	} catch {
		flight?.land();
		return undefined;
	}
}

function inView(el: Element): boolean {
	const view = viewport();
	return onScreen(rectOf(el), view.w, view.h);
}

export function morph(
	from: Element | null | undefined,
	update: () => void,
	to: () => Element | null | undefined,
): void {
	if (
		!(from instanceof Element) ||
		!from.isConnected ||
		!motionOk() ||
		!canPopover() ||
		(!active && !inView(from))
	) {
		stopSharedFlight();
		update();
		return;
	}
	const closing = from.closest("dialog");
	const flight = fly(
		{
			source: from,
			clip: false,
			image: true,
			ghost: closing?.open ? closing : null,
			find: to,
			incoming: (target) => {
				const dialog = target.closest("dialog");
				return dialog?.open && dialog !== closing ? dialog : null;
			},
		},
		false,
	);
	try {
		flushSync(update);
	} catch (err) {
		flight?.land();
		throw err;
	}
	if (!flight) return;
	if (closing?.open && flight.ghost) {
		flight.ghost.remove();
		flight.ghost = undefined;
	}
	flight.raise();
	flight.launch();
}

function mainView(): HTMLElement | null {
	return document.querySelector<HTMLElement>("main#content");
}

function anchorsFor(root: Element, href: string): Element[] {
	return Array.from(root.querySelectorAll("a[href]")).filter(
		(a) => a.getAttribute("href") === href,
	);
}

function cardFor(anchor: Element, song: boolean): Element | null {
	const picked = pickSource(anchor, song);
	if (!picked) return null;
	if (picked === anchor) return anchor;
	const main = mainView();
	if (main && !main.contains(picked)) return null;
	if (picked.contains(main)) return anchor;
	return cardSized(rectOf(picked), viewport().h) ? picked : anchor;
}

function titleIn(card: Element, anchor: Element | null): Element | null {
	const marked = card.matches("[data-shared-part='title']")
		? card
		: card.querySelector("[data-shared-part='title']");
	if (marked) return marked;
	if (anchor && card.contains(anchor) && anchor.textContent?.trim()) {
		return anchor;
	}
	return null;
}

function artIn(card: Element): Element | null {
	const marked = card.querySelector("[data-shared-part='art']");
	if (marked) return marked;
	const img = card.querySelector("img");
	if (!img) return null;
	const r = rectOf(img);
	return r.h >= 32 && r.w >= 32 ? img : null;
}

function heroIn(main: Element): Element {
	return main.querySelector("[data-shared-hero]") ?? main;
}

const trips: Trip[] = [];
let pendingTrip: Trip | undefined;
let shownUrl = "";
let heroTitle = { path: "", title: "" };

export function sharedTitle(pathname: string): string {
	return heroTitle.path === pathname ? heroTitle.title : "";
}

function cleanText(el: Element | null): string {
	return (el?.textContent ?? "").replace(/\s+/g, " ").trim();
}

export type RouteFlight = { title: string; launch: () => void };

export function openRoute(
	anchor: Element,
	href: string,
): RouteFlight | undefined {
	if (typeof window === "undefined") return undefined;
	let url: URL;
	try {
		url = new URL(href, window.location.href);
	} catch {
		return undefined;
	}
	const song = isSongPath(url.pathname);
	const outgoing = mainView();
	if (!outgoing?.contains(anchor)) return undefined;
	const card = cardFor(anchor, song);
	if (!card || (!active && !inView(card))) return undefined;
	const title = titleIn(card, anchor);
	const text = song ? cleanText(title) : "";
	const link = anchor.getAttribute("href") ?? "";
	pendingTrip = {
		list: urlKey(window.location.href),
		detail: "",
		href: link,
		index: Math.max(0, anchorsFor(outgoing, link).indexOf(anchor)),
		scroll: [window.scrollX, window.scrollY],
		length: 0,
	};
	heroTitle = { path: url.pathname, title: text };
	if (!motionOk()) return undefined;
	const fresh = () => {
		const main = mainView();
		return main && main !== outgoing ? main : null;
	};
	const flight = fly(
		{
			source: card,
			clip: true,
			title,
			art: artIn(card),
			ghost: outgoing,
			underBar: true,
			find: () => {
				const main = fresh();
				return main ? heroIn(main) : null;
			},
			screen: (el) => el.matches("main"),
			incoming: () => fresh(),
		},
		false,
	);
	if (!flight) return undefined;
	return { title: text, launch: () => flight.launch() };
}

function restoreScroll(trip: Trip): boolean {
	const [x, y] = trip.scroll;
	if (Math.abs(window.scrollY - y) < 1 && Math.abs(window.scrollX - x) < 1) {
		return true;
	}
	const room = document.documentElement.scrollHeight - window.innerHeight;
	if (room + 1 < y) return false;
	window.scrollTo({ left: x, top: y, behavior: "instant" });
	return true;
}

function restoreLater(trip: Trip, outgoing: Element | null) {
	let tries = 0;
	const step = () => {
		const main = mainView();
		const fresh = main && main !== outgoing;
		if ((fresh && restoreScroll(trip)) || ++tries > 30) return;
		requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
}

function travel(trip: Trip, back: boolean) {
	const outgoing = mainView();
	if (!outgoing) return;
	const song = isSongPath(trip.detail);
	const fresh = () => {
		const main = mainView();
		return main && main !== outgoing ? main : null;
	};
	const cardNow = (main: Element) => {
		const all = anchorsFor(main, trip.href);
		const anchor = all[trip.index] ?? all[0] ?? null;
		return { anchor, card: anchor ? cardFor(anchor, song) : null };
	};
	const skip = () => {
		stopSharedFlight();
		if (back) restoreLater(trip, outgoing);
	};
	if (!motionOk()) return skip();
	let source: Element | null;
	let title: Element | null;
	let art: Element | null;
	if (back) {
		source = heroIn(outgoing);
		title = source.querySelector("[data-shared-part='title']");
		art = source.querySelector("[data-shared-part='art']");
	} else {
		const hit = cardNow(outgoing);
		source = hit.card;
		title = hit.card ? titleIn(hit.card, hit.anchor) : null;
		art = hit.card ? artIn(hit.card) : null;
	}
	if (!source) return skip();
	const frame = rectOf(source);
	const seen = source === outgoing ? visibleRect(source, frame, true) : frame;
	const view = viewport();
	if (!active && !onScreen(seen, view.w, view.h)) return skip();
	let restored = !back;
	let found: Element | null = null;
	fly(
		{
			source,
			clip: true,
			title,
			art,
			ghost: outgoing,
			underBar: true,
			find: () => {
				const main = fresh();
				if (!main) return null;
				if (!restored) restored = restoreScroll(trip);
				if (!back) return heroIn(main);
				const hit = cardNow(main);
				found = hit.anchor;
				return hit.card;
			},
			titleOf: (card) => titleIn(card, found),
			artOf: (card) => artIn(card),
			screen: (el) => el.matches("main"),
			incoming: () => fresh(),
		},
		true,
	);
}

export function noteCommit() {
	if (typeof window === "undefined") return;
	const here = urlKey(window.location.href);
	const trip = pendingTrip;
	if (trip && here !== trip.list) {
		trip.detail = here;
		trip.length = window.history.length;
		pendingTrip = undefined;
		const dup = trips.findIndex(
			(t) => t.list === trip.list && t.detail === trip.detail,
		);
		if (dup >= 0) trips.splice(dup, 1);
		trips.unshift(trip);
		trips.length = Math.min(trips.length, TRIPS);
	}
	shownUrl = here;
}

function previousUrl(): string | null | undefined {
	const nav = (
		window as {
			navigation?: {
				currentEntry?: { index: number } | null;
				entries?: () => { url: string | null }[];
			};
		}
	).navigation;
	if (!nav?.currentEntry || typeof nav.entries !== "function") return undefined;
	const i = nav.currentEntry.index;
	if (i < 1) return null;
	return nav.entries()[i - 1]?.url ?? null;
}

export function returnInstead(target: string): boolean {
	if (typeof window === "undefined") return false;
	const here = urlKey(window.location.href);
	const trip = trips.find((t) => t.detail === here);
	if (!backInstead(trip, target, here, previousUrl(), window.history.length)) {
		return false;
	}
	window.history.back();
	return true;
}

export function watchHistory(): () => void {
	noteCommit();
	const onPop = () => {
		const to = urlKey(window.location.href);
		const from = shownUrl;
		shownUrl = to;
		pendingTrip = undefined;
		if (from === to) return;
		const hit = matchTrip(trips, from, to);
		if (!hit) {
			stopSharedFlight();
			return;
		}
		try {
			travel(hit.trip, hit.back);
		} catch {
			stopSharedFlight();
		}
	};
	const onHide = () => stopSharedFlight();
	const onVisible = () => {
		if (document.hidden) stopSharedFlight();
	};
	window.addEventListener("popstate", onPop, { capture: true });
	window.addEventListener("pagehide", onHide);
	document.addEventListener("visibilitychange", onVisible);
	return () => {
		window.removeEventListener("popstate", onPop, { capture: true });
		window.removeEventListener("pagehide", onHide);
		document.removeEventListener("visibilitychange", onVisible);
	};
}
