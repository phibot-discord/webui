import { readLocal, removeLocal, writeLocal } from "./local-store";
import { stripLocale } from "./locale-path";
import {
	REVIEW_OPENS_AT,
	REVIEW_PATH,
	REVIEW_YEAR,
	type ReviewPhase,
	reviewLinked,
} from "./review-window";

const LEGACY_SEEN_KEY = "phi-recap-seen";
const OPENED_KEY = "phi-recap-opened";
const SOON_KEY = "phi-recap-soon";
const LATER_KEY = "phi-recap-later";
const READY_KEY = "phi-recap-ready";
const KEYS = [LEGACY_SEEN_KEY, OPENED_KEY, SOON_KEY, LATER_KEY, READY_KEY];
const YEAR = String(REVIEW_YEAR);
const CHINA_OFFSET_MS = 8 * 3_600_000;
const MAX_TIMER_MS = 2 ** 31 - 1;

const memory = new Map<string, string>();

function recall(key: string): string | null {
	const stored = readLocal(key);
	return stored === undefined ? (memory.get(key) ?? null) : stored;
}

function keep(key: string, value: string): void {
	memory.set(key, value);
	writeLocal(key, value);
}

export type RecapNotice = "soon" | "ready";

export type RecapStored = {
	opened: boolean;
	soonDismissed: boolean;
	laterDay: string | null;
};

export type RecapNoteInput = {
	phase: ReviewPhase;
	now: number;
	here: boolean;
	signedIn: boolean;
	fromTimer: boolean;
	stored: RecapStored;
};

export type RecapAnswer = {
	ready: boolean;
	closed: boolean;
};

export function chinaDay(now: number): string {
	return new Date(now + CHINA_OFFSET_MS).toISOString().slice(0, 10);
}

export function onRecapPage(pathname: string): boolean {
	return stripLocale(pathname) === REVIEW_PATH;
}

export function recapNotice(input: RecapNoteInput): RecapNotice | null {
	const { phase, now, here, signedIn, fromTimer, stored } = input;
	if (!signedIn || here) return null;
	if (phase === "soon") return stored.soonDismissed ? null : "soon";
	if (fromTimer || !reviewLinked(phase) || stored.opened) return null;
	return stored.laterDay === chinaDay(now) ? null : "ready";
}

export function evaluateRecap(input: {
	phase: ReviewPhase;
	now: number;
	pathname: string;
	signedIn: boolean;
	fromTimer: boolean;
}): RecapNotice | null {
	const { phase, now, pathname, signedIn, fromTimer } = input;
	const here = onRecapPage(pathname);
	if (here && signedIn) visitRecap(phase);
	return recapNotice({
		phase,
		now,
		here,
		signedIn,
		fromTimer,
		stored: readRecapStored(),
	});
}

export function recapAnswer(body: unknown): RecapAnswer {
	const sent = typeof body === "object" && body !== null ? body : {};
	const closed = "closed" in sent && sent.closed === true;
	return { ready: !closed && "ready" in sent && sent.ready === true, closed };
}

export function cacheableAnswer(answer: RecapAnswer): boolean {
	return !answer.closed;
}

export function opensIn(phase: ReviewPhase, now: number): number | null {
	if (phase !== "soon") return null;
	return Math.min(Math.max(1, REVIEW_OPENS_AT - now), MAX_TIMER_MS);
}

export function readRecapStored(): RecapStored {
	return {
		opened: recall(OPENED_KEY) === YEAR,
		soonDismissed: recall(SOON_KEY) === YEAR,
		laterDay: recall(LATER_KEY),
	};
}

export function markRecapOpened(): void {
	keep(OPENED_KEY, YEAR);
}

export function visitRecap(phase: ReviewPhase): void {
	if (reviewLinked(phase)) markRecapOpened();
}

export function dismissSoon(): void {
	keep(SOON_KEY, YEAR);
}

export function postponeReady(now: number): void {
	keep(LATER_KEY, chinaDay(now));
}

export function cachedReady(day: string): boolean | undefined {
	const cached = readLocal(READY_KEY);
	if (!cached?.startsWith(`${YEAR}:${day}:`)) return undefined;
	return cached.endsWith(":1");
}

export function cacheReady(day: string, ready: boolean): void {
	writeLocal(READY_KEY, `${YEAR}:${day}:${ready ? 1 : 0}`);
}

export function forgetRecapNote(): void {
	memory.clear();
	for (const key of KEYS) removeLocal(key);
}
