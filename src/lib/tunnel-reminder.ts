export const TUNNEL_END_COOKIE = "phi-tunnel-end";
export const RENEW_DAYS = 5;
const DAY_MS = 86_400_000;
const DISMISS_KEY = "phi-notice:tunnel-end";

export function earliestEnd(
	devices: { expiresAt: string }[],
	now: number,
): number | null {
	const ends = devices
		.map((d) => Date.parse(d.expiresAt))
		.filter((t) => Number.isFinite(t) && t > now);
	return ends.length ? Math.min(...ends) : null;
}

export function tunnelEndCookie(
	end: number | null,
	now: number,
	secure: boolean,
): string {
	const tail = `; Path=/; SameSite=Lax${secure ? "; Secure" : ""}`;
	if (end === null) return `${TUNNEL_END_COOKIE}=; Max-Age=0${tail}`;
	const age = Math.min(
		40 * 86_400,
		Math.max(60, Math.ceil((end - now) / 1000) + 86_400),
	);
	return `${TUNNEL_END_COOKIE}=${end}; Max-Age=${age}${tail}`;
}

export function readTunnelEnd(cookie: string): number | null {
	const raw = cookie
		.split(";")
		.map((part) => part.trim())
		.find((part) => part.startsWith(`${TUNNEL_END_COOKIE}=`))
		?.slice(TUNNEL_END_COOKIE.length + 1);
	const end = Number(raw);
	return raw && Number.isFinite(end) && end > 0 ? end : null;
}

export type ReminderStage = "soon" | "last";

export function reminderStage(
	end: number | null,
	now: number,
): ReminderStage | null {
	if (end === null || end <= now) return null;
	const left = end - now;
	if (left > RENEW_DAYS * DAY_MS) return null;
	return left <= DAY_MS ? "last" : "soon";
}

const dismissValue = (end: number, stage: ReminderStage) => `${end}:${stage}`;

export function reminderDismissed(
	storage: Pick<Storage, "getItem"> | undefined,
	end: number,
	stage: ReminderStage,
): boolean {
	try {
		return storage?.getItem(DISMISS_KEY) === dismissValue(end, stage);
	} catch {
		return false;
	}
}

export function dismissReminder(
	storage: Pick<Storage, "setItem"> | undefined,
	end: number,
	stage: ReminderStage,
): void {
	try {
		storage?.setItem(DISMISS_KEY, dismissValue(end, stage));
	} catch {}
}
