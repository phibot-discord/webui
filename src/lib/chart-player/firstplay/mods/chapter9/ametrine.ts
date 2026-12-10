import { num } from "../../data";
import type { ModFactory } from "../../engine";
import { behaviour, effect, push, steps } from "./common";

const RAMP = 0.5;

function ramp(x: number): number {
	return Math.min(Math.max(x / RAMP, 0), 1);
}

export const ametrine: ModFactory = (data) => {
	const mb = behaviour(data, "AmetrineLevelMod");
	const vignette = effect(data, mb.simpleVignette);
	const chain = steps([vignette]);
	const start = num(mb.eventStartTime, 44);
	const end = num(mb.eventEndTime, 86);
	const target = num(mb.targetVignetteDarkness, 1);
	return {
		needs() {
			return [];
		},
		frame(t, out) {
			if (!vignette) return;
			let dark = 0;
			if (t >= start) dark = target * ramp(t - start);
			if (t >= end) dark *= 1 - ramp(t - end);
			vignette.s.darkness = dark;
			push(out, chain);
		},
	};
};
