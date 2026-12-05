import { evictOldest } from "@/phi/lib/lru";

const USER_PER_MIN = 10;
const IP_PER_MIN = 30;
const WINDOW_MS = 60_000;
const KEYS_MAX = 10_000;

const authHits = new Map<string, number[]>();
const anonHits = new Map<string, number[]>();

function bucketFor(key: string): Map<string, number[]> {
	return key.startsWith("user:") ? authHits : anonHits;
}

function take(
	key: string,
	limit: number,
	now: number,
): { ok: true } | { ok: false; retryAfter: number } {
	const store = bucketFor(key);
	const since = now - WINDOW_MS;
	const prev = store.get(key) ?? [];
	const live =
		prev[0] != null && prev[0] <= since ? prev.filter((t) => t > since) : prev;
	if (live.length >= limit) {
		store.delete(key);
		store.set(key, live);
		const oldest = live[0] ?? now;
		return {
			ok: false,
			retryAfter: Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000)),
		};
	}
	live.push(now);
	store.delete(key);
	store.set(key, live);
	evictOldest(store, KEYS_MAX);
	return { ok: true };
}

export function rateLimit(
	opts: { userId?: string; ip: string },
	now = Date.now(),
): { ok: true } | { ok: false; retryAfter: number } {
	const ip = take(`ip:${opts.ip}`, IP_PER_MIN, now);
	if (!ip.ok) return ip;
	if (opts.userId) return take(`user:${opts.userId}`, USER_PER_MIN, now);
	return ip;
}

export function rateLimitBy(
	key: string,
	perMinute: number,
	now = Date.now(),
): { ok: true } | { ok: false; retryAfter: number } {
	return take(key, perMinute, now);
}

export function resetRateLimitForTest() {
	authHits.clear();
	anonHits.clear();
}

export function clientIp(headers: Headers): string {
	const vercel = headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
	const cf = headers.get("cf-connecting-ip")?.trim();
	const trustCf =
		Boolean(headers.get("cf-ray")?.trim()) ||
		process.env.PHI_TRUST_CF_IP === "1";
	if (cf && (trustCf || !vercel)) return cf;
	if (vercel) return vercel;
	const forwarded = headers.get("x-forwarded-for");
	if (forwarded) {
		const first = forwarded.split(",")[0]?.trim();
		if (first) return first;
	}
	return headers.get("x-real-ip")?.trim() || "unknown";
}
