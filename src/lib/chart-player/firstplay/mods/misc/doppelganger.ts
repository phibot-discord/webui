import { pidOf } from "../../data";
import type {
	FxContext,
	FxMod,
	ModFactory,
	NoteInfo,
	Rgba,
} from "../../engine";
import { get, Painter } from "./ui";

const TRIGGER_START = 109.718;
const TRIGGER_LOOP_OFFSET = 1.907;
const TRIGGER_LOOP_TIME = 0.1;
const HD_UNLOCK_NOTE = 8192;
const HD_BPM = 140;
const NOTE_TOLERANCE = 1e-3;

export function vignetteWeight(t: number, fade: number): number {
	if (t >= TRIGGER_START) return 1;
	const f = Math.max(fade, 0);
	const s = TRIGGER_START - f;
	if (t <= s || f <= 0) return 0;
	return Math.min(Math.max((t - s) / f, 0), 1);
}

export const doppelganger: ModFactory = (data, env): FxMod => {
	const mb = data.script("DoppelgangerLevelEffect")?.[1].data;
	const fadeRaw = get(mb, "fadeDuration");
	const fade = typeof fadeRaw === "number" ? fadeRaw : 0.8;
	const sprite = pidOf(get(mb, "vignette"));
	const loopFrom = TRIGGER_START + TRIGGER_LOOP_OFFSET;
	const loopTo = loopFrom + TRIGGER_LOOP_TIME;
	const unlockTime = (HD_UNLOCK_NOTE * 1.875) / HD_BPM;
	const strip = env.level === "HD";
	const paint = new Painter();
	const color: Rgba = [1, 1, 1, 0];
	return {
		frame() {},
		top(ctx: FxContext, t: number) {
			const w = vignetteWeight(t, fade);
			if (!(w > 0) || !sprite) return;
			const s = ctx.sprite(sprite);
			if (!s) return;
			color[3] = w;
			paint.at(ctx, 0, 0, 2 * ctx.world.halfW, 2 * ctx.world.halfH, color, s);
		},
		audio() {
			return {
				script: {
					at: loopTo,
					segments: [
						{
							from: loopFrom,
							to: loopTo,
							repeat: Number.POSITIVE_INFINITY,
						},
					],
				},
			};
		},
		drop(note: NoteInfo) {
			return strip && Math.abs(note.time - unlockTime) < NOTE_TOLERANCE;
		},
	};
};
