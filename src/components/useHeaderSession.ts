"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import {
	canReuseCachedSession,
	type HeaderSession,
	needsSessionLoad,
	SIGNED_OUT,
} from "@/lib/header-session";

const STALE_KEY = "phi-session-stale";
const CACHE_KEY = "phi-header-session-v1";

let current = SIGNED_OUT;
let loadedFor: string | null = null;
const listeners = new Set<() => void>();

function publish(next: HeaderSession) {
	current = next;
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function readStale(): boolean {
	try {
		return sessionStorage.getItem(STALE_KEY) === "1";
	} catch {
		return false;
	}
}

function writeStale(on: boolean) {
	try {
		if (on) sessionStorage.setItem(STALE_KEY, "1");
		else sessionStorage.removeItem(STALE_KEY);
	} catch {}
}

function readCached(): { session: HeaderSession; at: number } | undefined {
	try {
		const raw = sessionStorage.getItem(CACHE_KEY);
		if (!raw) return undefined;
		const parsed = JSON.parse(raw) as {
			session?: Partial<HeaderSession>;
			at?: unknown;
		};
		if (
			typeof parsed.at !== "number" ||
			typeof parsed.session?.signedIn !== "boolean"
		) {
			return undefined;
		}
		return {
			at: parsed.at,
			session: {
				signedIn: parsed.session.signedIn,
				name:
					typeof parsed.session.name === "string" ? parsed.session.name : null,
				image:
					typeof parsed.session.image === "string"
						? parsed.session.image
						: null,
			},
		};
	} catch {
		return undefined;
	}
}

function writeCached(session: HeaderSession | null) {
	try {
		if (!session) sessionStorage.removeItem(CACHE_KEY);
		else {
			sessionStorage.setItem(
				CACHE_KEY,
				JSON.stringify({ session, at: Date.now() }),
			);
		}
	} catch {}
}

async function load(path: string) {
	loadedFor = path;
	writeStale(false);
	try {
		const res = await fetch("/api/session", { cache: "no-store" });
		if (res.ok) {
			const next = (await res.json()) as HeaderSession;
			writeCached(next);
			publish(next);
		}
	} catch {}
}

export function markSessionChanged() {
	writeStale(true);
	writeCached(null);
}

export function useHeaderSession(): HeaderSession {
	const path = usePathname();
	const session = useSyncExternalStore(
		subscribe,
		() => current,
		() => SIGNED_OUT,
	);
	useEffect(() => {
		const stale = readStale();
		if (!needsSessionLoad(loadedFor, path, stale)) return;
		if (loadedFor === null) {
			const cached = readCached();
			if (canReuseCachedSession(cached, path, stale)) {
				loadedFor = path;
				publish(cached.session);
				return;
			}
		}
		void load(path);
	}, [path]);
	return session;
}
