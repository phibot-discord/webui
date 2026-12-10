import type { ModFactory } from "../../engine";
import { ametrine } from "./ametrine";
import { desultory } from "./desultory";
import { hate } from "./hate";
import { message } from "./message";

export const mods: Record<string, ModFactory> = {
	HateLevelEffects: hate,
	DesultorySignalsLevelEffects: desultory,
	MessageLevelEffects: message,
	AmetrineLevelMod: ametrine,
};
