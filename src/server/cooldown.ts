export const REFRESH_COOLDOWN_MS = 120_000;
export const BYPASS_CACHE_COOLDOWN_MS = 3 * 60 * 60 * 1000;

export type CooldownStore = {
	set: (
		key: string,
		value: unknown,
		opts?: { nx?: boolean; ttlMs?: number },
	) => Promise<string | null>;
	ttlMs: (key: string) => Promise<number>;
};

export type CooldownClaim = { ok: boolean; remainMs: number };

export function cooldownsOff(): boolean {
	return process.env.NODE_ENV === "development";
}

export async function cooldownRemaining(
	store: Pick<CooldownStore, "ttlMs">,
	key: string,
): Promise<number> {
	if (cooldownsOff()) return 0;
	const n = await store.ttlMs(key);
	// biome-ignore lint/complexity/useMathMinMax: NaN must read as 0, which Math.max would not do
	return n > 0 ? n : 0;
}

export async function claimCooldown(
	store: CooldownStore,
	key: string,
	ttlMs: number,
): Promise<CooldownClaim> {
	if (cooldownsOff()) return { ok: true, remainMs: 0 };
	const locked = await store.set(key, "1", { nx: true, ttlMs });
	if (locked !== "OK") {
		const remain = await cooldownRemaining(store, key);
		return { ok: false, remainMs: remain > 0 ? remain : ttlMs };
	}
	return { ok: true, remainMs: ttlMs };
}

export function retryAfterSec(remainMs: number) {
	return Math.max(1, Math.ceil(remainMs / 1000));
}

export function cooldownClock(remainMs: number): string {
	const total = retryAfterSec(remainMs);
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const seconds = String(total % 60).padStart(2, "0");
	if (!hours) return `${minutes}:${seconds}`;
	return `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`;
}
