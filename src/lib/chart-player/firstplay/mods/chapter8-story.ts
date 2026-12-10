import type { ModFactory } from "../engine";
import { theChariot } from "./chapter8-story/chariot";
import { hpDisplay } from "./chapter8-story/hp";
import { luminescence } from "./chapter8-story/luminescence";
import { retribution, retributionSecond } from "./chapter8-story/retribution";

export const mods: Record<string, ModFactory> = {
	TheChariotLevelEffect: theChariot,
	LuminescenceLevelEffect: luminescence,
	RetributionEffect: retribution,
	RetributionEffectSecondPhase: retributionSecond,
	HPDisplay: hpDisplay,
};
