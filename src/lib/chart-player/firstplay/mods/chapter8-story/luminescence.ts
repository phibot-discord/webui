import type { ModData } from "../../data";
import type {
	FxContext,
	FxFrame,
	FxMod,
	ModEnv,
	ModFactory,
	NoteInfo,
} from "../../engine";
import type { Director } from "../../track";
import type { AudioPlan } from "../../types";
import { clamp01, collect, num, pidOf, scoreAt, scriptData } from "./common";
import { Particles } from "./particles";
import { Story } from "./story";

const PASS_RATIO = 0.92;
const FADE = 1;

class Luminescence implements FxMod {
	private readonly story: Story;
	private readonly particles: Particles;
	private readonly bg: Director;
	private readonly play: number;
	private readonly stop: number;
	private readonly check: number;
	private readonly target: number;

	constructor(
		data: ModData,
		private readonly env: ModEnv,
	) {
		const eff = scriptData(data, "LuminescenceLevelEffect");
		this.play = num(eff.startEffectTime, 130.5);
		this.stop = num(eff.stopTime, 150);
		this.check = num(eff.scoreCheckTime, 130.434);
		const targets: Record<string, number> = {
			EZ: num(eff.ezTargetScore, 744344),
			HD: num(eff.hdTargetScore, 736919),
			IN: num(eff.inTargetScore, 853090),
		};
		this.target = (targets[env.level] ?? 0) * PASS_RATIO;
		this.bg = data.director(eff.blackBgOpacity);
		this.story = new Story(data, eff, env, this.stop);
		this.particles = new Particles(data, pidOf(eff.particles), {
			play: this.play,
			boom: num(eff.explosionTime, 133),
			stop: this.stop,
		});
	}

	private pass(): boolean {
		return scoreAt(this.env, this.check) >= this.target;
	}

	needs(): string[] {
		return [...this.story.needs(), ...this.particles.needs()];
	}

	setup(ctx: FxContext) {
		this.particles.setup(ctx);
	}

	drop(note: NoteInfo): boolean {
		collect(this.env, this, note);
		return false;
	}

	frame(t: number, out: FxFrame) {
		const pass = t < this.check || this.pass();
		const dim = this.bg.evaluate(pass ? t : Math.min(t, this.check));
		out.backdrop *= 1 - clamp01(dim);
		if (!pass || t <= this.play) return;
		out.caption *= 1 - clamp01((t - this.play) / FADE);
		this.story.frame(t, out);
	}

	under(ctx: FxContext, t: number) {
		if (t > this.play && this.pass()) this.particles.draw(ctx, t);
	}

	over(ctx: FxContext, t: number) {
		if (t >= this.stop && this.pass()) this.story.over(ctx, t);
	}

	top(ctx: FxContext, t: number) {
		if (t >= this.stop && this.pass()) this.story.top(ctx, t);
	}

	audio(): AudioPlan {
		const self = this;
		return {
			get cues() {
				return self.pass() ? self.story.cues() : [];
			},
			get end() {
				return self.pass() ? self.story.end : undefined;
			},
		};
	}

	dispose(ctx: FxContext) {
		this.story.dispose(ctx);
		this.particles.dispose(ctx);
	}
}

export const luminescence: ModFactory = (data, env) =>
	new Luminescence(data, env);
