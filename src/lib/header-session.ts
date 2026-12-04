import { stripLocale } from "./locale-path";

export type HeaderSession = {
	signedIn: boolean;
	name: string | null;
	image: string | null;
};

export const SIGNED_OUT: HeaderSession = {
	signedIn: false,
	name: null,
	image: null,
};

export const SESSION_CACHE_TTL_MS = 3 * 60 * 1000;
const SIGNED_IN_PATH = /^\/(?:me|account)(?:\/|$)/;

export function needsSessionLoad(
	loadedFor: string | null,
	path: string,
	stale: boolean,
): boolean {
	return loadedFor === null || (loadedFor !== path && stale);
}

export function canReuseCachedSession(
	cached: { session: HeaderSession; at: number } | undefined,
	path: string,
	stale: boolean,
	now = Date.now(),
): cached is { session: HeaderSession; at: number } {
	if (!cached || stale) return false;
	if (now - cached.at > SESSION_CACHE_TTL_MS || now < cached.at) return false;
	if (!cached.session.signedIn && SIGNED_IN_PATH.test(stripLocale(path))) {
		return false;
	}
	return true;
}
