import type { ModFactory } from "../engine";
import { c9s6 } from "./misc/c9s6";
import { doppelganger } from "./misc/doppelganger";
import { introduction } from "./misc/introduction";
import { qzk } from "./misc/qzk";

export const mods: Record<string, ModFactory> = {
	DoppelgangerLevelEffect: doppelganger,
	Qzk: qzk,
	Introduction: introduction,
	C9S6LevelEffect: c9s6,
};
