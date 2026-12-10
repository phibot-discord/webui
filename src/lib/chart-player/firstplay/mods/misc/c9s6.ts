import type { FxFrame, FxMod, ModFactory } from "../../engine";
import type { PostKind, PostStep } from "../../post";
import type { Director } from "../../track";
import { get } from "./ui";

const KINDS = new Set<string>([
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

const SETTINGS = [
	"glitch",
	"rgbShift",
	"vignettePlus",
	"esc_Settings",
] as const;

const WRITES: [string, (typeof SETTINGS)[number], string][] = [
	["glitchRange", "glitch", "glitchRange"],
	["rgbShiftDeform", "rgbShift", "screenDeform"],
	["rgbShiftRadius", "rgbShift", "radius"],
	["vignetteSmoothness", "vignettePlus", "smoothness"],
	["vignetteRadius", "vignettePlus", "radius"],
	["vignetteDarkness", "vignettePlus", "darkness"],
	["vignetteNoiseBrightness", "vignettePlus", "noiseBrightness"],
	["vignetteNoiseSaturation", "vignettePlus", "noiseSaturation"],
	["vignetteLineOpacity", "vignettePlus", "lineOpacity"],
	["Brightness", "esc_Settings", "brightness"],
	["Saturation", "esc_Settings", "saturation"],
	["Contrast", "esc_Settings", "contrast"],
];

type Write = { dir: Director; s: Record<string, unknown>; key: string };

export const c9s6: ModFactory = (data): FxMod => {
	const mb = data.script("C9S6LevelEffect")?.[1].data;
	const steps: PostStep[] = [];
	const bySetting = new Map<string, Record<string, unknown>>();
	for (const name of SETTINGS) {
		const o = data.ref(get(mb, name));
		const kind = o?.script?.split(".").pop() ?? "";
		if (!o || !KINDS.has(kind)) continue;
		const s: Record<string, unknown> = { ...o.data, enabled: 1 };
		bySetting.set(name, s);
		steps.push({ kind: kind as PostKind, s, id: `C9S6LevelEffect:${name}` });
	}
	const writes: Write[] = [];
	for (const [field, setting, key] of WRITES) {
		const s = bySetting.get(setting);
		const raw = get(mb, field);
		if (s && raw) writes.push({ dir: data.director(raw), s, key });
	}
	return {
		frame(t: number, out: FxFrame) {
			for (const w of writes) w.s[w.key] = w.dir.evaluate(t);
			for (const step of steps) out.post.push(step);
			out.caption = 0;
		},
	};
};
