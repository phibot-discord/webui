import type { ModFactory } from "../engine";

type Group = () => Promise<Record<string, ModFactory>>;

const chapter8Time: Group = () => import("./chapter8-time").then((m) => m.mods);
const chapter8Story: Group = () =>
	import("./chapter8-story").then((m) => m.mods);
const chapter9: Group = () => import("./chapter9").then((m) => m.mods);
const rrharil: Group = () => import("./rrharil").then((m) => m.mods);
const misc: Group = () => import("./misc").then((m) => m.mods);

const GROUPS: [Group, string[]][] = [
	[chapter8Time, ["DFLevelEffect", "Destruction321LevelEffect"]],
	[
		chapter8Story,
		[
			"TheChariotLevelEffect",
			"LuminescenceLevelEffect",
			"RetributionEffect",
			"RetributionEffectSecondPhase",
			"HPDisplay",
		],
	],
	[
		chapter9,
		[
			"HateLevelEffects",
			"DesultorySignalsLevelEffects",
			"MessageLevelEffects",
			"AmetrineLevelMod",
		],
	],
	[rrharil, ["RrharilEventEnter", "001UiChange", "100UiChange"]],
	[misc, ["DoppelgangerLevelEffect", "Qzk", "Introduction", "C9S6LevelEffect"]],
];

export const MODS: Record<string, () => Promise<ModFactory | null>> =
	Object.fromEntries(
		GROUPS.flatMap(([group, names]) =>
			names.map((name) => [name, () => group().then((m) => m[name] ?? null)]),
		),
	);

export function modLoader(
	name: string,
): (() => Promise<ModFactory | null>) | null {
	return Object.hasOwn(MODS, name) ? (MODS[name] ?? null) : null;
}
