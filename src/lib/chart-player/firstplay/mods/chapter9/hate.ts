import { pidOf } from "../../data";
import type { ModFactory } from "../../engine";
import {
	behaviour,
	color8,
	DIMMED,
	effect,
	push,
	steps,
	Tracks,
} from "./common";

export const hate: ModFactory = (data) => {
	const mb = behaviour(data, "HateLevelEffects");
	const d = new Tracks(data, mb);
	const glitch = effect(data, mb.glitch);
	const rgbShift = effect(data, mb.rgbShift);
	const vignette = effect(data, mb.vignettePlus);
	const lens = effect(data, mb.lensDistortion);
	const balance = effect(data, mb.colorBalance);
	const chain = steps([glitch, rgbShift, vignette, lens, balance]);
	const conv = d.get("conv");
	const edge = d.get("edgeSmoothness");
	const radius = d.get("vignetteRadius");
	const dark = d.get("vignetteDarkness");
	const noise = d.get("vignetteNoiseBrightness");
	const line = d.get("vignetteLineOpacity");
	const range = d.get("glitchRange");
	const shift = d.get("shiftRadius");
	const exposure = d.get("exposure");
	const saturate = d.get("saturate");
	const contrast = d.get("contrast");
	const mask = d.get("bgAlpha");
	return {
		needs() {
			const pid = pidOf(glitch?.s.glitchTex);
			return pid ? [pid] : [];
		},
		frame(t, out) {
			if (vignette) {
				const s = vignette.s;
				s.radius = radius.evaluate(t);
				s.darkness = dark.evaluate(t);
				s.noiseBrightness = noise.evaluate(t);
				s.lineOpacity = line.evaluate(t);
			}
			if (rgbShift) rgbShift.s.radius = shift.evaluate(t);
			if (lens) {
				lens.s.convergence = conv.evaluate(t);
				lens.s.edgeSmoothness = edge.evaluate(t);
			}
			if (balance) {
				balance.s.brightness = exposure.evaluate(t);
				balance.s.saturation = saturate.evaluate(t);
				balance.s.contrast = contrast.evaluate(t);
			}
			if (glitch) glitch.s.glitchRange = range.evaluate(t);
			push(out, chain);
			out.caption = 0;
			out.backdrop *= DIMMED * (1 - color8(mask.evaluate(t)));
		},
	};
};
