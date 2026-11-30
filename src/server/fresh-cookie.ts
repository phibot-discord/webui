import { AsyncLocalStorage } from "node:async_hooks";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { FRESH_SCRIPT_COOKIE } from "@/lib/tap-wait";
import type { FreshHooks, FreshPointer } from "./kv";

export const FRESH_COOKIE = "phi-fresh";
export const FRESH_WINDOW_MS = 65_000;
export const FRESH_MAX = 16;
const FRESH_MAX_CHARS = 2_048;
const FRESH_SKEW_MS = 60_000;
const ENTRY = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{16})\.([0-9a-z]{1,11})$/;

export type FreshEntry = { d: string; n: string; t: number };

type FreshCookieOptions = {
	httpOnly: true;
	sameSite: "lax";
	path: "/";
	secure: boolean;
	maxAge: number;
};

export type FreshJar = {
	get: (name: string) => { value: string } | undefined;
	set: (name: string, value: string, options: FreshCookieOptions) => unknown;
};

type FreshState = {
	own: FreshEntry[];
	script: FreshEntry[];
	incoming: FreshEntry[];
	sent?: FreshEntry[];
	stuck?: boolean;
};

type FreshContext = { jar: FreshJar; secret: string; state: FreshState };

type FreshBatch = { entries?: FreshEntry[] };

const states = new WeakMap<FreshJar, FreshState>();
const signingKeys = new Map<string, Buffer>();
const batches = new AsyncLocalStorage<FreshBatch>();

function freshSecret(): string | undefined {
	return process.env.AUTH_SECRET?.trim() || undefined;
}

function signingKey(secret: string): Buffer {
	const known = signingKeys.get(secret);
	if (known) return known;
	const key = createHmac("sha256", secret)
		.update("phi-fresh-pointers")
		.digest();
	signingKeys.clear();
	signingKeys.set(secret, key);
	return key;
}

function sign(payload: string, secret: string): string {
	return createHmac("sha256", signingKey(secret))
		.update(payload)
		.digest("base64url");
}

export function freshLive(entry: FreshEntry, now: number): boolean {
	const age = now - entry.t;
	return age > -FRESH_SKEW_MS && age < FRESH_WINDOW_MS;
}

export function encodeFresh(entries: FreshEntry[], secret: string): string {
	const payload = entries
		.map((e) => `${e.d}.${e.n}.${e.t.toString(36)}`)
		.join("~");
	return `${payload}!${sign(payload, secret)}`;
}

export function decodeFresh(
	raw: string | undefined,
	secret: string,
): FreshEntry[] {
	if (!raw || raw.length > FRESH_MAX_CHARS) return [];
	const cut = raw.lastIndexOf("!");
	if (cut <= 0) return [];
	const payload = raw.slice(0, cut);
	const got = Buffer.from(raw.slice(cut + 1));
	const want = Buffer.from(sign(payload, secret));
	if (got.length !== want.length || !timingSafeEqual(got, want)) return [];
	const parts = payload.split("~");
	if (parts.length > FRESH_MAX) return [];
	const out: FreshEntry[] = [];
	for (const part of parts) {
		const [, d, n, t36] = ENTRY.exec(part) ?? [];
		const t = Number.parseInt(t36 ?? "", 36);
		if (!d || !n || !Number.isSafeInteger(t)) return [];
		out.push({ d, n, t });
	}
	return out;
}

export function mergeFresh(lists: FreshEntry[][], now: number): FreshEntry[] {
	const seen = new Set<string>();
	const out: FreshEntry[] = [];
	const live = lists.flat().filter((e) => freshLive(e, now));
	for (const e of live.sort((a, b) => b.t - a.t)) {
		if (seen.has(e.d)) continue;
		seen.add(e.d);
		out.push(e);
	}
	return out.slice(0, FRESH_MAX);
}

export function withFresh(
	list: FreshEntry[],
	entry: FreshEntry,
	now: number,
): FreshEntry[] {
	return mergeFresh([[entry], list.filter((e) => e.d !== entry.d)], now);
}

export function readFresh(
	jar: Pick<FreshJar, "get">,
	secret: string,
	now = Date.now(),
): { own: FreshEntry[]; script: FreshEntry[]; incoming: FreshEntry[] } {
	const own = decodeFresh(jar.get(FRESH_COOKIE)?.value, secret);
	const script = decodeFresh(jar.get(FRESH_SCRIPT_COOKIE)?.value, secret);
	return { own, script, incoming: mergeFresh([own, script], now) };
}

function cookieOptions(list: FreshEntry[], now: number): FreshCookieOptions {
	const end = Math.max(...list.map((e) => e.t + FRESH_WINDOW_MS));
	return {
		httpOnly: true,
		sameSite: "lax",
		path: "/",
		secure: process.env.NODE_ENV === "production",
		maxAge: Math.max(1, Math.ceil((end - now) / 1000) + 5),
	};
}

function newNonce(): string {
	return randomBytes(12).toString("base64url");
}

async function requestJar(): Promise<FreshJar | undefined> {
	try {
		return (await cookies()) as unknown as FreshJar;
	} catch {
		return undefined;
	}
}

async function contextOf(
	jarOf: () => Promise<FreshJar | undefined>,
): Promise<FreshContext | undefined> {
	const secret = freshSecret();
	if (!secret) return undefined;
	const jar = await jarOf();
	if (!jar) return undefined;
	let state = states.get(jar);
	if (!state) {
		state = readFresh(jar, secret);
		states.set(jar, state);
	}
	return { jar, secret, state };
}

export function freshHooks(
	jarOf: () => Promise<FreshJar | undefined> = requestJar,
): FreshHooks {
	return {
		lookup: async (digest) => {
			const ctx = await contextOf(jarOf);
			if (!ctx) return [];
			const now = Date.now();
			return ctx.state.incoming.flatMap((e): FreshPointer[] =>
				e.d === digest && freshLive(e, now) ? [{ nonce: e.n, at: e.t }] : [],
			);
		},
		nonce: async () => {
			if (batches.getStore()) return newNonce();
			const ctx = await contextOf(jarOf);
			if (!ctx || ctx.state.stuck) return undefined;
			return newNonce();
		},
		record: async (digest, nonce, at) => {
			const entry = { d: digest, n: nonce, t: at };
			const batch = batches.getStore();
			const ctx = await contextOf(jarOf);
			if (batch) {
				batch.entries = withFresh(
					batch.entries ?? ctx?.state.script ?? [],
					entry,
					Date.now(),
				);
				return;
			}
			if (!ctx || ctx.state.stuck) return;
			const now = Date.now();
			const next = withFresh(ctx.state.sent ?? ctx.state.own, entry, now);
			try {
				ctx.jar.set(
					FRESH_COOKIE,
					encodeFresh(next, ctx.secret),
					cookieOptions(next, now),
				);
			} catch {
				ctx.state.stuck = true;
				return;
			}
			ctx.state.sent = next;
		},
	};
}

export function freshBatch():
	| {
			run: <T>(fn: () => Promise<T>) => Promise<T>;
			line: () => { fresh: string } | undefined;
	  }
	| undefined {
	const secret = freshSecret();
	if (!secret) return undefined;
	const batch: FreshBatch = {};
	return {
		run: (fn) => batches.run(batch, fn),
		line: () =>
			batch.entries?.length
				? { fresh: encodeFresh(batch.entries, secret) }
				: undefined,
	};
}
