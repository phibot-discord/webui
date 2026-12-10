import type { ModData } from "../../data";
import type {
	FxContext,
	FxFrame,
	FxMod,
	ModEnv,
	ModFactory,
	NoteInfo,
} from "../../engine";
import type { AudioPlan } from "../../types";
import { clamp01, collect, num, scoreAt, scriptData } from "./common";
import { Story } from "./story";

const PASS_SCORE = 920000;
const FADE = 1;

class TheChariot implements FxMod {
	private readonly story: Story;
	private readonly t0: number;

	constructor(
		data: ModData,
		private readonly env: ModEnv,
	) {
		const eff = scriptData(data, "TheChariotEffect");
		this.t0 = num(eff.endTime, 145.5);
		this.story = new Story(data, eff, env, this.t0);
	}

	private pass(): boolean {
		return scoreAt(this.env, this.t0) >= PASS_SCORE;
	}

	needs(): string[] {
		return this.story.needs();
	}

	drop(note: NoteInfo): boolean {
		collect(this.env, this, note);
		return false;
	}

	frame(t: number, out: FxFrame) {
		if (t < this.t0 || !this.pass()) return;
		const keep = 1 - clamp01((t - this.t0) / FADE);
		out.caption *= keep;
		out.backdrop *= keep;
		this.story.frame(t, out);
	}

	over(ctx: FxContext, t: number) {
		if (t >= this.t0 && this.pass()) this.story.over(ctx, t);
	}

	top(ctx: FxContext, t: number) {
		if (t >= this.t0 && this.pass()) this.story.top(ctx, t);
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
	}
}

export const theChariot: ModFactory = (data, env) => new TheChariot(data, env);
