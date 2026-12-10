export type Lang = "en" | "zh" | "ja";

export type PlayOptions = {
	backdrop?: "black";
	lead?: number;
};

export type PlayEntry = {
	id: string;
	song: string;
	levels: string[];
	mods: string[];
	options?: PlayOptions;
};

export type ModRef = { file: string; v: string };

export type FirstPlayIndex = {
	v: number;
	game: string;
	plays: PlayEntry[];
	mods: Record<string, ModRef>;
};

export type FirstPlaySource = {
	play: PlayEntry;
	base: string;
	mods: { name: string; file: string; v: string }[];
	level?: string;
	lang?: Lang;
};

export type PPtr = { $: string } | null;

export type ModObject = {
	type: string;
	name?: string;
	script?: string;
	data: Record<string, unknown>;
};

export type AssetKind = "image" | "audio" | "font";

export type AssetEntry = {
	file: string;
	v: string;
	kind: AssetKind | string;
	w?: number;
	h?: number;
	layers?: number;
};

export type ModFile = {
	v: number;
	name: string;
	key: string;
	root: string;
	objects: Record<string, ModObject>;
	assets: Record<string, AssetEntry>;
};

export type ClipKey = [number, number, number, number];

export type ClipCurve = {
	path: string;
	type: string;
	attribute: string;
	keys: ClipKey[];
};

export type ClipRefCurve = {
	path: string;
	type: string;
	attribute: string;
	keys: [number, PPtr][];
};

export type ClipEvent = {
	time: number;
	functionName: string;
	data: string;
	intParameter: number;
	floatParameter: number;
};

export type ClipData = {
	m_Name: string;
	length: number;
	frameRate: number;
	loop: boolean;
	curves: ClipCurve[];
	pptr: ClipRefCurve[];
	events: ClipEvent[];
};

export type CurveKey = {
	time: number;
	value: number;
	inSlope: number;
	outSlope: number;
	weightedMode?: number;
	inWeight?: number;
	outWeight?: number;
};

export type CurveData = {
	m_Curve: CurveKey[];
	m_PreInfinity?: number;
	m_PostInfinity?: number;
};

export type DirectorKey = {
	time: number;
	separated: number | boolean;
	value: number;
	endValue: number;
	startValue: number;
	easeType: number;
	animationCurve?: CurveData | null;
};

export type DirectorData = { keys: DirectorKey[] };

export type AudioCue = {
	at: number;
	sound: string;
	gain?: number;
	loop?: boolean;
	stop?: number;
	fadeIn?: number;
	fadeOut?: number;
	rate?: number;
};

export type AudioSegment = {
	from: number;
	to: number;
	rate?: number;
	repeat?: number;
};

export type AudioPlan = {
	cues?: AudioCue[];
	music?: { at: number; gain: number }[];
	script?: { at: number; segments: AudioSegment[] };
	hitsUntil?: number;
	end?: number;
};
