import { Clip, Director, num } from "./track";
import type {
	AssetEntry,
	ClipData,
	DirectorData,
	ModFile,
	ModObject,
} from "./types";

export { num };

export function pidOf(v: unknown): string | null {
	if (!v || typeof v !== "object") return null;
	const id = (v as { $?: unknown }).$;
	return typeof id === "string" ? id : null;
}

function field(o: unknown, key: string): unknown {
	return o && typeof o === "object"
		? (o as Record<string, unknown>)[key]
		: undefined;
}

function scriptMatches(script: string | undefined, name: string): boolean {
	return !!script && (script === name || script.endsWith(`.${name}`));
}

const TRANSFORMS = new Set(["Transform", "RectTransform"]);

export class ModData {
	readonly name: string;
	readonly key: string;
	readonly root: string;
	private readonly objects: Record<string, ModObject>;
	private readonly assets: Record<string, AssetEntry>;
	private readonly clips = new Map<string, Clip | null>();

	constructor(readonly file: ModFile) {
		this.name = String(file.name ?? "");
		this.key = String(file.key ?? "");
		this.root = String(file.root ?? "");
		this.objects = file.objects ?? {};
		this.assets = file.assets ?? {};
	}

	pids(): string[] {
		return Object.keys(this.objects);
	}

	assetPids(): string[] {
		return Object.keys(this.assets);
	}

	obj(pid: string | null | undefined): ModObject | null {
		return pid && Object.hasOwn(this.objects, pid)
			? (this.objects[pid] ?? null)
			: null;
	}

	ref(v: unknown): ModObject | null {
		return this.obj(pidOf(v));
	}

	asset(pid: string | null | undefined): AssetEntry | null {
		return pid && Object.hasOwn(this.assets, pid)
			? (this.assets[pid] ?? null)
			: null;
	}

	ofType(type: string): [string, ModObject][] {
		return Object.entries(this.objects).filter(([, o]) => o.type === type);
	}

	scripts(name: string): [string, ModObject][] {
		return Object.entries(this.objects).filter(([, o]) =>
			scriptMatches(o.script, name),
		);
	}

	script(name: string): [string, ModObject] | null {
		return this.scripts(name)[0] ?? null;
	}

	named(name: string, type?: string): [string, ModObject] | null {
		for (const e of Object.entries(this.objects)) {
			if (e[1].name === name && (type === undefined || e[1].type === type)) {
				return e;
			}
		}
		return null;
	}

	gameObject(pid: string | null | undefined): string | null {
		const o = this.obj(pid);
		if (!o) return null;
		if (o.type === "GameObject") return pid ?? null;
		return pidOf(o.data.m_GameObject);
	}

	components(go: string | null | undefined): string[] {
		const list = this.obj(go)?.data.m_Component;
		if (!Array.isArray(list)) return [];
		const out: string[] = [];
		for (const entry of list) {
			const pid =
				pidOf(field(entry, "component")) ??
				pidOf(Array.isArray(entry) ? entry[1] : null) ??
				pidOf(entry);
			if (pid) out.push(pid);
		}
		return out;
	}

	component(
		go: string | null | undefined,
		typeOrScript: string,
	): [string, ModObject] | null {
		for (const pid of this.components(go)) {
			const o = this.obj(pid);
			if (!o) continue;
			if (o.type === typeOrScript || scriptMatches(o.script, typeOrScript)) {
				return [pid, o];
			}
		}
		return null;
	}

	transform(go: string | null | undefined): string | null {
		for (const pid of this.components(go)) {
			const o = this.obj(pid);
			if (o && TRANSFORMS.has(o.type)) return pid;
		}
		return null;
	}

	children(go: string | null | undefined): string[] {
		const tr = this.obj(this.transform(go));
		const list = tr?.data.m_Children;
		if (!Array.isArray(list)) return [];
		return list
			.map((c) => this.gameObject(pidOf(c)))
			.filter((p): p is string => p !== null);
	}

	parent(go: string | null | undefined): string | null {
		const tr = this.obj(this.transform(go));
		return this.gameObject(pidOf(tr?.data.m_Father));
	}

	path(go: string | null | undefined, from: string = this.root): string {
		const names: string[] = [];
		let cur = go ?? null;
		for (let guard = 0; cur && cur !== from && guard < 256; guard++) {
			names.push(this.obj(cur)?.name ?? "");
			cur = this.parent(cur);
		}
		return names.reverse().join("/");
	}

	find(path: string, from: string = this.root): string | null {
		let cur: string | null = from;
		if (!path) return cur;
		for (const part of path.split("/")) {
			if (!cur) return null;
			const next: string | undefined = this.children(cur).find(
				(c) => this.obj(c)?.name === part,
			);
			cur = next ?? null;
		}
		return cur;
	}

	clip(pid: string | null | undefined): Clip | null {
		if (!pid) return null;
		if (this.clips.has(pid)) return this.clips.get(pid) ?? null;
		const o = this.obj(pid);
		const clip =
			o && o.type === "AnimationClip"
				? new Clip(o.data as unknown as ClipData)
				: null;
		this.clips.set(pid, clip);
		return clip;
	}

	director(v: unknown): Director {
		return new Director(v as DirectorData | null | undefined);
	}
}

export type ImageAsset = {
	kind: "image";
	url: string;
	w: number;
	h: number;
	layers: number;
	array: boolean;
	flipped: boolean;
	sources: TexImageSource[];
};

export type SoundAsset = {
	kind: "audio";
	url: string;
	buffer: AudioBuffer | null;
};

export type FontAsset = {
	kind: "font";
	url: string;
	file: string;
	family: string | null;
};

export type LoadedAsset = ImageAsset | SoundAsset | FontAsset;

const jobs = new Map<string, Promise<unknown>>();
const ASSET_FILE = /^firstplay\/a\/[0-9a-f]{32}\.[a-z0-9]{2,5}$/;
let scope = "";

export function scopeFirstPlay(key: string) {
	if (key === scope) return;
	scope = key;
	for (const k of [...jobs.keys()]) if (!k.startsWith("font:")) jobs.delete(k);
}

function once<T>(key: string, job: () => Promise<T>): Promise<T> {
	const hit = jobs.get(key);
	if (hit) return hit as Promise<T>;
	const next = job();
	jobs.set(key, next);
	next.catch(() => {
		if (jobs.get(key) === next) jobs.delete(key);
	});
	return next;
}

export function assetUrl(base: string, file: string, v: string): string {
	return `${base}${file}?v=${encodeURIComponent(v)}`;
}

async function get(url: string): Promise<Response> {
	const res = await fetch(url, { mode: "cors", credentials: "omit" });
	if (!res.ok) throw new Error(`firstplay ${res.status} ${url}`);
	return res;
}

export function fetchMod(
	base: string,
	ref: { file: string; v: string },
): Promise<ModData> {
	const url = assetUrl(base, ref.file, ref.v);
	return once(`mod:${url}`, async () => {
		const json = (await (await get(url)).json()) as ModFile;
		if (!json || typeof json !== "object" || !json.objects) {
			throw new Error(`firstplay mod ${ref.file}`);
		}
		return new ModData(json);
	});
}

const BITMAP: ImageBitmapOptions = {
	imageOrientation: "flipY",
	premultiplyAlpha: "none",
	colorSpaceConversion: "none",
};

async function elementImage(blob: Blob): Promise<HTMLImageElement> {
	const src = URL.createObjectURL(blob);
	try {
		const img = new Image();
		img.decoding = "async";
		img.src = src;
		await img.decode();
		return img;
	} finally {
		setTimeout(() => URL.revokeObjectURL(src), 0);
	}
}

function loadImage(
	url: string,
	entry: AssetEntry,
	array: boolean,
): Promise<ImageAsset> {
	return once(`img:${url}:${array ? 1 : 0}`, async () => {
		const blob = await (await get(url)).blob();
		const layers = array ? Math.max(1, Math.round(num(entry.layers, 1))) : 1;
		if (typeof createImageBitmap !== "function") {
			if (array) throw new Error("firstplay: no ImageBitmap");
			const img = await elementImage(blob);
			return {
				kind: "image",
				url,
				w: img.naturalWidth,
				h: img.naturalHeight,
				layers: 1,
				array: false,
				flipped: false,
				sources: [img],
			};
		}
		if (!array) {
			const bmp = await createImageBitmap(blob, BITMAP);
			return {
				kind: "image",
				url,
				w: bmp.width,
				h: bmp.height,
				layers: 1,
				array: false,
				flipped: true,
				sources: [bmp],
			};
		}
		const whole = await createImageBitmap(blob, {
			premultiplyAlpha: "none",
			colorSpaceConversion: "none",
		});
		const w = whole.width;
		const h = Math.floor(whole.height / layers);
		const sources = await Promise.all(
			Array.from({ length: layers }, (_, i) =>
				createImageBitmap(whole, 0, i * h, w, h, BITMAP),
			),
		);
		whole.close();
		return {
			kind: "image",
			url,
			w,
			h,
			layers,
			array: true,
			flipped: true,
			sources,
		};
	});
}

function loadSound(url: string, audio: BaseAudioContext): Promise<SoundAsset> {
	return once(`snd:${url}`, async () => {
		const bytes = await (await get(url)).arrayBuffer();
		return {
			kind: "audio" as const,
			url,
			buffer: await audio.decodeAudioData(bytes),
		};
	}).catch(() => ({ kind: "audio" as const, url, buffer: null }));
}

function familyOf(file: string): string {
	const name = file.split("/").pop() ?? file;
	return `fp-${name.replace(/\.[^.]*$/, "").replace(/[^A-Za-z0-9_-]/g, "")}`;
}

export function loadFont(url: string, file: string): Promise<FontAsset> {
	return once(`font:${url}`, async () => {
		const bytes = await (await get(url)).arrayBuffer();
		const family = familyOf(file);
		const face = new FontFace(family, bytes);
		await face.load();
		document.fonts.add(face);
		return { kind: "font" as const, url, file, family };
	}).catch(() => ({ kind: "font" as const, url, file, family: null }));
}

export async function loadAssets(
	mods: readonly ModData[],
	base: string,
	audio: BaseAudioContext,
	only: ReadonlySet<string> | null = null,
): Promise<Map<string, LoadedAsset>> {
	const wanted = new Map<string, { entry: AssetEntry; array: boolean }>();
	for (const mod of mods) {
		for (const pid of mod.assetPids()) {
			if (wanted.has(pid) || (only && !only.has(pid))) continue;
			const entry = mod.asset(pid);
			if (!entry || typeof entry.file !== "string") continue;
			if (!ASSET_FILE.test(entry.file)) continue;
			const array =
				mod.obj(pid)?.type === "Texture2DArray" ||
				(entry.layers !== undefined &&
					entry.kind !== "audio" &&
					entry.kind !== "font");
			wanted.set(pid, { entry, array });
		}
	}
	const out = new Map<string, LoadedAsset>();
	await Promise.all(
		[...wanted].map(async ([pid, { entry, array }]) => {
			const url = assetUrl(base, entry.file, String(entry.v ?? ""));
			const asset: LoadedAsset =
				entry.kind === "audio"
					? await loadSound(url, audio)
					: entry.kind === "font"
						? ({ kind: "font", url, file: entry.file, family: null } as const)
						: await loadImage(url, entry, array);
			out.set(pid, asset);
		}),
	);
	return out;
}
