import { clearCardBlobs } from "./card-fetch";

const REFRESH_UNTIL_KEY = "phi.web.refreshUntil";
const BYPASS_UNTIL_KEY = "phi.web.bypassUntil";
const BUST_EPOCH_KEY = "phi.web.cardEpoch";
const PHIRA_REFRESH_UNTIL_KEY = "phi.web.phiraRefreshUntil";
const PHIRA_BYPASS_UNTIL_KEY = "phi.web.phiraBypassUntil";
const PHIRA_BUST_EPOCH_KEY = "phi.web.phiraCardEpoch";
const COMMUNITY_REFRESH_UNTIL_KEY = "phi.web.phiraCommunityRefreshUntil";
const COMMUNITY_BYPASS_UNTIL_KEY = "phi.web.phiraCommunityBypassUntil";
const COMMUNITY_BUST_EPOCH_KEY = "phi.web.phiraCommunityCardEpoch";
const SAVE_REFRESHED_EVENT = "phi-save-refreshed";

type Listener = () => void;
const listeners = new Set<Listener>();

let hydrated = false;
let reloadToken = "";
let refreshUntil = 0;
let bypassUntil = 0;
let bustEpoch = "";
let phiraRefreshUntil = 0;
let phiraBypassUntil = 0;
let phiraBustEpoch = "";
let communityRefreshUntil = 0;
let communityBypassUntil = 0;
let communityBustEpoch = "";

function readUntil(key: string) {
	const n = Number(sessionStorage.getItem(key) || 0);
	return Number.isFinite(n) ? n : 0;
}

function hydrateFromSession() {
	if (hydrated || typeof window === "undefined") return;
	hydrated = true;
	try {
		refreshUntil = Math.max(refreshUntil, readUntil(REFRESH_UNTIL_KEY));
		bypassUntil = Math.max(bypassUntil, readUntil(BYPASS_UNTIL_KEY));
		if (!bustEpoch) bustEpoch = sessionStorage.getItem(BUST_EPOCH_KEY) || "";
		phiraRefreshUntil = Math.max(
			phiraRefreshUntil,
			readUntil(PHIRA_REFRESH_UNTIL_KEY),
		);
		phiraBypassUntil = Math.max(
			phiraBypassUntil,
			readUntil(PHIRA_BYPASS_UNTIL_KEY),
		);
		if (!phiraBustEpoch) {
			phiraBustEpoch = sessionStorage.getItem(PHIRA_BUST_EPOCH_KEY) || "";
		}
		communityRefreshUntil = Math.max(
			communityRefreshUntil,
			readUntil(COMMUNITY_REFRESH_UNTIL_KEY),
		);
		communityBypassUntil = Math.max(
			communityBypassUntil,
			readUntil(COMMUNITY_BYPASS_UNTIL_KEY),
		);
		if (!communityBustEpoch) {
			communityBustEpoch =
				sessionStorage.getItem(COMMUNITY_BUST_EPOCH_KEY) || "";
		}
	} catch {
		/* private mode */
	}
}

function emit() {
	for (const fn of listeners) fn();
	if (typeof window !== "undefined") {
		window.dispatchEvent(new CustomEvent(SAVE_REFRESHED_EVENT));
	}
}

function writeSession(key: string, value: string) {
	try {
		sessionStorage.setItem(key, value);
	} catch {
		/* private mode */
	}
}

export function subscribeSaveRefresh(onStoreChange: Listener) {
	listeners.add(onStoreChange);
	return () => {
		listeners.delete(onStoreChange);
	};
}

export function getReloadToken(): string {
	hydrateFromSession();
	return reloadToken;
}

export function getRefreshUntil(): number {
	hydrateFromSession();
	return refreshUntil;
}

export function cooldownMsFromServer(
	data: unknown,
	headers?: Headers | null,
): number {
	const obj =
		data && typeof data === "object" ? (data as Record<string, unknown>) : {};
	if (
		typeof obj.cooldownMs === "number" &&
		Number.isFinite(obj.cooldownMs) &&
		obj.cooldownMs > 0
	) {
		return Math.round(obj.cooldownMs);
	}
	const raw = obj.retryAfter ?? headers?.get("retry-after");
	const sec = typeof raw === "number" ? raw : Number(raw);
	if (Number.isFinite(sec) && sec > 0) return Math.round(sec * 1000);
	return 0;
}

function persistUntil(
	key: string,
	setUntil: (n: number) => void,
	remainMs: number,
) {
	hydrateFromSession();
	if (!(remainMs > 0)) return;
	const until = Date.now() + remainMs;
	setUntil(until);
	writeSession(key, String(until));
	emit();
}

export function persistCooldown(remainMs: number) {
	persistUntil(
		REFRESH_UNTIL_KEY,
		(n) => {
			refreshUntil = n;
		},
		remainMs,
	);
}

export function getBypassUntil(): number {
	hydrateFromSession();
	return bypassUntil;
}

export function persistBypassCooldown(remainMs: number) {
	persistUntil(
		BYPASS_UNTIL_KEY,
		(n) => {
			bypassUntil = n;
		},
		remainMs,
	);
}

export function persistBustEpoch(epoch: string) {
	hydrateFromSession();
	if (!/^[\w.-]{1,96}$/.test(epoch)) return;
	bustEpoch = epoch;
	writeSession(BUST_EPOCH_KEY, epoch);
}

export function getBustEpoch(): string {
	hydrateFromSession();
	return bustEpoch;
}

export function getPhiraRefreshUntil(): number {
	hydrateFromSession();
	return phiraRefreshUntil;
}

export function persistPhiraCooldown(remainMs: number) {
	persistUntil(
		PHIRA_REFRESH_UNTIL_KEY,
		(n) => {
			phiraRefreshUntil = n;
		},
		remainMs,
	);
}

export function getPhiraBypassUntil(): number {
	hydrateFromSession();
	return phiraBypassUntil;
}

export function persistPhiraBypassCooldown(remainMs: number) {
	persistUntil(
		PHIRA_BYPASS_UNTIL_KEY,
		(n) => {
			phiraBypassUntil = n;
		},
		remainMs,
	);
}

export function persistPhiraBustEpoch(epoch: string) {
	hydrateFromSession();
	if (!/^[\w.-]{1,96}$/.test(epoch)) return;
	phiraBustEpoch = epoch;
	writeSession(PHIRA_BUST_EPOCH_KEY, epoch);
}

export function getPhiraBustEpoch(): string {
	hydrateFromSession();
	return phiraBustEpoch;
}

export function getCommunityRefreshUntil(): number {
	hydrateFromSession();
	return communityRefreshUntil;
}

export function persistCommunityCooldown(remainMs: number) {
	persistUntil(
		COMMUNITY_REFRESH_UNTIL_KEY,
		(n) => {
			communityRefreshUntil = n;
		},
		remainMs,
	);
}

export function getCommunityBypassUntil(): number {
	hydrateFromSession();
	return communityBypassUntil;
}

export function persistCommunityBypassCooldown(remainMs: number) {
	persistUntil(
		COMMUNITY_BYPASS_UNTIL_KEY,
		(n) => {
			communityBypassUntil = n;
		},
		remainMs,
	);
}

export function persistCommunityBustEpoch(epoch: string) {
	hydrateFromSession();
	if (!/^[\w.-]{1,96}$/.test(epoch)) return;
	communityBustEpoch = epoch;
	writeSession(COMMUNITY_BUST_EPOCH_KEY, epoch);
}

export function getCommunityBustEpoch(): string {
	hydrateFromSession();
	return communityBustEpoch;
}

function reloadCards(fresh: boolean) {
	hydrateFromSession();
	reloadToken = String(Date.now());
	clearCardBlobs({ fresh });
	emit();
}

export function persistCardReload() {
	reloadCards(true);
}

export function bumpCardReload() {
	reloadCards(false);
}

export function cardFetchUrl(
	src: string,
	extra: Record<string, string | undefined>,
): string {
	const u = new URL(src, "http://local.invalid");
	for (const [key, value] of Object.entries(extra)) {
		if (value) u.searchParams.set(key, value);
	}
	return `${u.pathname}${u.search}`;
}
