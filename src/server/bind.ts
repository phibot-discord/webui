import { isCloudSyncToken } from "@/phi/lib/cloud-sync";
import { kvKey } from "@/phi/lib/const";
import { evictOldest } from "@/phi/lib/lru";
import type { PhiRuntime } from "@/phi/lib/runtime";
import { clearUser, getToken, updateSave } from "@/phi/lib/saves";
import { isTapApiFailure, isTapRateLimited } from "@/phi/lib/tapapi";
import { isGlobalTapLogin, type TapQrData } from "@/phi/lib/taptap";
import { noteTokenUser } from "./account-link";
import { type PlayerSummary, playerFromSave } from "./bound";
import { type DataHost, getDataHost } from "./data-host";
import { logger, withDiscordUid } from "./logger";
import { clearManual, leaveManualMode, loadManual } from "./manual";
import { clearPracticeList } from "./practice-list";
import { setCompareOptIn } from "./share";
import { ensureSongInfo } from "./song-info";

export type BindServer = "cn" | "gb";

const QR_KEY = (userId: string) => kvKey("webQr", userId);
const QR_LOCK = (userId: string) => kvKey("qrbind", userId);
const QR_FINISH_LOCK = (userId: string) => kvKey("webQrLock", userId);
const QR_FINISH_LOCK_MS = 3 * 60_000;
const SAVE_LEFT = (userId: string) => kvKey("webSaveLeft", userId);

export type QrStored = {
	deviceId: string;
	data: TapQrData;
	global: boolean;
};

export type BindOk = PlayerSummary;

export type BindErr = {
	error:
		| "already_bound"
		| "banned"
		| "invalid_token"
		| "qr_busy"
		| "qr_expired"
		| "bind_failed"
		| "unbind_failed"
		| "tapapi_unavailable"
		| "tapapi_rate_limited"
		| "not_bound";
	status: number;
	detail?: string;
};

export function asServer(raw: unknown, globalFlag?: unknown): BindServer {
	if (raw === "gb" || raw === "global" || globalFlag === true) return "gb";
	return "cn";
}

export function sanitizeErrorDetail(raw: string): string | undefined {
	const cleaned = raw
		.split(/\r?\n/, 1)[0]
		?.replace(/https?:\/\/\S+/gi, "[redacted-url]")
		.trim()
		.slice(0, 160)
		.replace(/[\s:,"'(]*<[!/a-z].*$/i, "");
	return cleaned || undefined;
}

export function failBind(err: unknown): BindErr {
	const msg = err instanceof Error ? err.message : String(err);
	logger.error("bind failed", err instanceof Error ? err : msg);
	if (isTapRateLimited(err)) {
		return { error: "tapapi_rate_limited", status: 502 };
	}
	if (isTapApiFailure(err)) {
		return { error: "tapapi_unavailable", status: 502 };
	}
	if (/banned/i.test(msg)) return { error: "banned", status: 403 };
	if (/already bound/i.test(msg))
		return { error: "already_bound", status: 409 };
	return {
		error: "bind_failed",
		status: 502,
		detail: sanitizeErrorDetail(msg),
	};
}

function qrSucceeded(
	result: {
		success?: boolean;
		data?: { kid?: string; access_token?: string; error?: string };
	} | null,
) {
	if (!result) return false;
	if (result.success) return true;
	return Boolean(result.data?.kid && result.data?.access_token);
}

export type QrShown = {
	expiresIn: number;
	intervalMs: number;
	openUrl: string;
	qr: string;
};

export async function startQrBind(
	userId: string,
	server: unknown,
	globalFlag?: unknown,
): Promise<QrShown | BindErr> {
	return withDiscordUid(userId, () =>
		startQrBindFor(userId, server, globalFlag),
	);
}

async function startQrBindFor(
	userId: string,
	server: unknown,
	globalFlag?: unknown,
): Promise<QrShown | BindErr> {
	const host = await getDataHost();
	if (await getToken(host.rt, userId))
		return { error: "already_bound", status: 409 };
	if (await host.db.get(QR_KEY(userId))) await clearQr(userId);
	const locked = await host.store.set(QR_LOCK(userId), "1", {
		nx: true,
		ttlMs: 15 * 60 * 1000,
	});
	if (locked !== "OK") return { error: "qr_busy", status: 409 };

	const global = asServer(server, globalFlag) === "gb";
	try {
		const { stored, ...shown } = await requestQr(host.rt, global);
		const ttlMs = shown.expiresIn * 1000;
		await host.db.set(QR_KEY(userId), JSON.stringify(stored), ttlMs);
		await host.store.set(QR_LOCK(userId), "1", { ttlMs });
		return shown;
	} catch (err) {
		await clearQr(userId);
		return failBind(err);
	}
}

export async function requestQr(
	rt: PhiRuntime,
	global: boolean,
): Promise<QrShown & { stored: QrStored }> {
	const request = await rt.getQRcode.getRequest(global);
	const data = request.data;
	const url = data?.qrcode_url;
	if (!url || !request.deviceId) {
		logger.error(`qr missing url ${JSON.stringify(request).slice(0, 400)}`);
		throw new Error("TapTap did not return a QR login URL.");
	}
	const expiresIn = Math.min(
		Math.max(Number(data?.expires_in) || 300, 30),
		840,
	);
	const intervalMs = Math.max(2000, (Number(data?.interval) || 2) * 1000);
	const png = await rt.getQRcode.getQRcode(url, global);
	return {
		stored: {
			deviceId: request.deviceId,
			data: {
				device_code: data?.device_code || undefined,
				qrcode_url: url,
			},
			global,
		},
		expiresIn,
		intervalMs,
		openUrl: url,
		qr: `data:image/png;base64,${png.toString("base64")}`,
	};
}

function parseQrStored(raw: string | null | undefined): QrStored | undefined {
	if (!raw) return;
	try {
		return JSON.parse(raw) as QrStored;
	} catch {
		return;
	}
}

export async function clearQrAt(qrKey: string, lockKey: string) {
	const host = await getDataHost();
	await Promise.all([
		host.db.del(qrKey).catch(() => undefined),
		host.store.del(lockKey).catch(() => 0),
	]);
}

export type QrResume = {
	resume: {
		result: {
			success?: boolean;
			data?: {
				kid?: string;
				access_token?: string;
				mac_key?: string;
				scope?: string;
				error?: string;
			};
		};
		useGlobal: boolean;
	};
};

export function isQrResume(
	value: QrWait | BindOk | BindErr | QrResume,
): value is QrResume {
	return "resume" in value;
}

export async function peekQrBind(
	userId: string,
): Promise<QrWait | BindOk | BindErr | QrResume> {
	return withDiscordUid(userId, () => peekQrBindFor(userId));
}

async function qrGone(
	host: Awaited<ReturnType<typeof getDataHost>>,
	userId: string,
	bound?: string,
): Promise<BindOk | BindErr> {
	await clearQr(userId);
	const token = bound ?? (await getToken(host.rt, userId));
	if (token) {
		const save = await host.lib.loadSaveByToken(host.rt, host.db, token);
		if (save) return playerFromSave(save);
		return { error: "already_bound", status: 409 };
	}
	return { error: "qr_expired", status: 410 };
}

export type QrWait = { status: "waiting" | "scanned"; rateLimited?: true };

async function pollQr(rt: PhiRuntime, stored: QrStored, useGlobal: boolean) {
	try {
		return {
			result: await rt.getQRcode.checkQRCodeResult(stored, useGlobal),
		};
	} catch (err) {
		if (isTapRateLimited(err))
			return { result: null, rateLimited: true as const };
		throw err;
	}
}

function qrWaiting(rateLimited?: true): QrWait {
	return rateLimited
		? { status: "waiting", rateLimited }
		: { status: "waiting" };
}

const QR_PENDING = new Set([
	"authorization_pending",
	"authorization_waiting",
	"slow_down",
]);

export async function peekQrAt(
	qrKey: string,
	lockKey: string,
): Promise<QrWait | { error: "qr_expired"; status: 410 } | QrResume> {
	const host = await getDataHost();
	const stored = parseQrStored(await host.db.get(qrKey));
	if (!stored) return { error: "qr_expired", status: 410 };
	const useGlobal = isGlobalTapLogin(stored, stored.global);
	const { result, rateLimited } = await pollQr(host.rt, stored, useGlobal);
	if (qrSucceeded(result) && result) return { resume: { result, useGlobal } };
	const err = result?.data?.error;
	if (err === "authorization_waiting") return { status: "scanned" };
	if (err != null && !QR_PENDING.has(err)) {
		if (await host.store.get(lockKey)) return { status: "scanned" };
		await host.db.del(qrKey).catch(() => undefined);
		return { error: "qr_expired", status: 410 };
	}
	return qrWaiting(rateLimited);
}

const QR_TOKEN_CHECK_MS = 10_000;
const qrTokenCheckedAt = new Map<string, number>();
const QR_TOKEN_CHECK_MAX = 500;

function qrTokenCheckDue(userId: string): boolean {
	const now = Date.now();
	const last = qrTokenCheckedAt.get(userId);
	if (last != null && now - last < QR_TOKEN_CHECK_MS) return false;
	qrTokenCheckedAt.delete(userId);
	qrTokenCheckedAt.set(userId, now);
	evictOldest(qrTokenCheckedAt, QR_TOKEN_CHECK_MAX);
	return last != null;
}

export function resetQrPollForTest() {
	qrTokenCheckedAt.clear();
}

async function peekQrBindFor(
	userId: string,
): Promise<QrWait | BindOk | BindErr | QrResume> {
	const host = await getDataHost();
	const stored = parseQrStored(await host.db.get(QR_KEY(userId)));
	if (!stored) return qrGone(host, userId);

	const useGlobal = isGlobalTapLogin(stored, stored.global);
	const { result, rateLimited } = await pollQr(host.rt, stored, useGlobal);
	if (qrSucceeded(result) && result) return { resume: { result, useGlobal } };
	const err = result?.data?.error;
	const dead = err != null && !QR_PENDING.has(err);
	if (dead || qrTokenCheckDue(userId)) {
		const token = await getToken(host.rt, userId);
		if (token) return qrGone(host, userId, token);
	}
	if (err === "authorization_waiting") return { status: "scanned" };
	return qrWaiting(rateLimited);
}

export async function finishQrBind(
	userId: string,
	resume: QrResume["resume"],
): Promise<BindOk | BindErr> {
	return withDiscordUid(userId, () => finishQrBindLocked(userId, resume));
}

async function finishQrBindLocked(
	userId: string,
	resume: QrResume["resume"],
): Promise<BindOk | BindErr> {
	const host = await getDataHost();
	const locked = await host.store.set(QR_FINISH_LOCK(userId), "1", {
		nx: true,
		ttlMs: QR_FINISH_LOCK_MS,
	});
	if (locked !== "OK") return { error: "qr_busy", status: 409 };
	try {
		return await finishQrBindFor(userId, resume);
	} finally {
		await host.store.del(QR_FINISH_LOCK(userId)).catch(() => 0);
	}
}

async function finishQrBindFor(
	userId: string,
	resume: QrResume["resume"],
): Promise<BindOk | BindErr> {
	const host = await getDataHost();
	const songInfo = ensureSongInfo();
	songInfo.catch(() => undefined);
	let token: string;
	try {
		token = String(
			(await host.rt.getQRcode.getSessionToken(
				resume.result,
				resume.useGlobal,
			)) || "",
		).replace(/\s/g, "");
	} catch (err) {
		await clearQr(userId);
		return failBind(err);
	}
	if (!/^[a-z0-9A-Z]{25}$/.test(token)) {
		await clearQr(userId);
		return { error: "invalid_token", status: 400 };
	}
	try {
		await songInfo;
		const bindStarted = Date.now();
		const save = await updateSave(host.rt, host.db, userId, {
			token,
			global: resume.useGlobal,
		});
		await Promise.all([clearQr(userId), leaveManual(userId, bindStarted)]);
		await noteTokenUser(userId, token);
		return playerFromSave(save);
	} catch (err) {
		await clearQr(userId);
		return failBind(err);
	}
}

export async function bindWithToken(
	userId: string,
	rawToken: unknown,
	server: unknown,
	globalFlag?: unknown,
): Promise<BindOk | BindErr> {
	return withDiscordUid(userId, () =>
		bindWithTokenFor(userId, rawToken, server, globalFlag),
	);
}

async function bindWithTokenFor(
	userId: string,
	rawToken: unknown,
	server: unknown,
	globalFlag?: unknown,
): Promise<BindOk | BindErr> {
	const host = await getDataHost();
	const songInfo = ensureSongInfo();
	songInfo.catch(() => undefined);
	if (await getToken(host.rt, userId))
		return { error: "already_bound", status: 409 };
	const token = String(rawToken || "").replace(/\s/g, "");
	if (!/^[a-z0-9A-Z]{25}$/.test(token))
		return { error: "invalid_token", status: 400 };
	try {
		await songInfo;
		const bindStarted = Date.now();
		const save = await updateSave(host.rt, host.db, userId, {
			token,
			global: asServer(server, globalFlag) === "gb",
		});
		await Promise.all([clearQr(userId), leaveManual(userId, bindStarted)]);
		await noteTokenUser(userId, token);
		return playerFromSave(save);
	} catch (err) {
		return failBind(err);
	}
}

export async function switchBind(
	host: DataHost,
	userId: string,
	token: string,
	global: boolean,
	opts?: { carryHistory?: boolean },
) {
	const existing = await getToken(host.rt, userId);
	if (existing === token)
		return updateSave(host.rt, host.db, userId, { bound: token, global });
	const bindStarted = Date.now();
	const save = await updateSave(host.rt, host.db, userId, {
		token,
		bound: existing,
		global,
		replace: true,
	});
	if (opts?.carryHistory && existing) {
		await import("@/phi/lib/history")
			.then((m) => m.carrySaveHistory(host.db, existing, token))
			.catch((err: unknown) =>
				logger.warn(
					`history carry failed: ${err instanceof Error ? err.message : err}`,
				),
			);
	}
	await leaveManual(userId, bindStarted);
	return save;
}

export async function bindCloudSync(
	userId: string,
	token: string,
	opts?: { onlyIfUnbound?: boolean },
): Promise<{ status: "bound" | "unchanged" } | BindErr> {
	return withDiscordUid(userId, async () => {
		const host = await getDataHost();
		const current = await getToken(host.rt, userId);
		if (current === token) return { status: "unchanged" };
		if (opts?.onlyIfUnbound) {
			if (current || (await loadManual(host.db, userId)))
				return { status: "unchanged" };
		}
		try {
			await ensureSongInfo();
			if (opts?.onlyIfUnbound) {
				if (
					(await getToken(host.rt, userId)) ||
					(await loadManual(host.db, userId))
				)
					return { status: "unchanged" };
				await updateSave(host.rt, host.db, userId, {
					token,
					global: false,
				});
			} else {
				await switchBind(host, userId, token, false, { carryHistory: true });
			}
			await noteTokenUser(userId, token);
			await host.db.del(SAVE_LEFT(userId));
			return { status: "bound" };
		} catch (err) {
			if (
				opts?.onlyIfUnbound &&
				/already bound/i.test(err instanceof Error ? err.message : String(err))
			) {
				return { status: "unchanged" };
			}
			return failBind(err);
		}
	});
}

function leaveManual(userId: string, bindStarted: number) {
	return leaveManualMode(userId, bindStarted).catch((err) =>
		logger.warn(
			`manual mode kept after a bind: ${err instanceof Error ? err.message : err}`,
		),
	);
}

export async function cancelQrBind(userId: string): Promise<{ ok: true }> {
	await clearQr(userId);
	return { ok: true };
}

export async function unbindAccount(
	userId: string,
): Promise<{ ok: true } | BindErr> {
	return withDiscordUid(userId, () => unbindAccountFor(userId));
}

async function unbindAccountFor(
	userId: string,
): Promise<{ ok: true } | BindErr> {
	const host = await getDataHost();
	try {
		const before = await getToken(host.rt, userId);
		const [had] = await Promise.all([
			clearUser(host.rt, userId),
			clearQr(userId),
		]);
		if (!had && !(await clearManual(userId)))
			return { error: "not_bound", status: 409 };
		await Promise.all([
			setCompareOptIn(userId, false),
			clearPracticeList(userId),
			isCloudSyncToken(before)
				? host.db.set(SAVE_LEFT(userId), "1")
				: undefined,
		]);
		return { ok: true };
	} catch (err) {
		logger.error("unbind failed", err);
		return { error: "unbind_failed", status: 502 };
	}
}

function clearQr(userId: string) {
	return clearQrAt(QR_KEY(userId), QR_LOCK(userId));
}

export async function leftCloudSync(userId: string): Promise<boolean> {
	const host = await getDataHost();
	return Boolean(await host.db.get(SAVE_LEFT(userId)));
}
