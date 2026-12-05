import { randomBytes } from "node:crypto";
import { kvKey } from "@/phi/lib/const";
import { getToken } from "@/phi/lib/saves";
import type { TapLogin } from "@/phi/lib/taptap";
import { noteTokenUser, tapSignInUser } from "./account-link";
import { isTapUserId, sealTapTicket, tapUserId } from "./auth-tickets";
import { signInAvatar } from "./avatar";
import {
	asServer,
	type BindErr,
	type BindOk,
	clearQrAt,
	failBind,
	peekQrAt,
	type QrResume,
	type QrShown,
	type QrWait,
	requestQr,
	switchBind,
} from "./bind";
import { playerFromSave } from "./bound";
import { getDataHost } from "./data-host";
import { withDiscordUid } from "./logger";
import { proofFor } from "./session-proof";
import { ensureSongInfo } from "./song-info";

const LOGIN_KEY = (loginId: string) => kvKey("webTapLogin", loginId);
const LOGIN_LOCK = (loginId: string) => kvKey("webTapLoginLock", loginId);
const LOGIN_LOCK_MS = 3 * 60_000;

export function newLoginId(): string {
	return randomBytes(24).toString("base64url");
}

export async function startTapLogin(
	loginId: string,
	server: unknown,
	globalFlag?: unknown,
): Promise<QrShown | BindErr> {
	const host = await getDataHost();
	try {
		const global = asServer(server, globalFlag) === "gb";
		const { stored, ...shown } = await requestQr(host.rt, global);
		await host.db.set(
			LOGIN_KEY(loginId),
			JSON.stringify(stored),
			shown.expiresIn * 1000,
		);
		return shown;
	} catch (err) {
		return failBind(err);
	}
}

export function peekTapLogin(
	loginId: string,
): Promise<QrWait | BindErr | QrResume> {
	return peekQrAt(LOGIN_KEY(loginId), LOGIN_LOCK(loginId));
}

export async function finishTapLogin(
	loginId: string,
	resume: QrResume["resume"],
): Promise<(BindOk & { ticket: string }) | BindErr> {
	const host = await getDataHost();
	const locked = await host.store.set(LOGIN_LOCK(loginId), "1", {
		nx: true,
		ttlMs: LOGIN_LOCK_MS,
	});
	if (locked !== "OK") return { error: "qr_busy", status: 409 };
	const songInfo = ensureSongInfo();
	songInfo.catch(() => undefined);
	try {
		let login: TapLogin;
		try {
			login = await host.rt.getQRcode.login(resume.result, resume.useGlobal);
		} catch (err) {
			return failBind(err);
		}
		const token = String(login.sessionToken || "").replace(/\s/g, "");
		if (!/^[a-z0-9A-Z]{25}$/.test(token))
			return { error: "invalid_token", status: 400 };
		const objectId = login.objectId;
		if (!objectId)
			return failBind(new Error("TapTap sign-in returned no Phigros account."));
		let userId = await tapSignInUser(objectId, token);
		if (!isTapUserId(userId)) {
			const held = await getToken(host.rt, userId);
			if (held && held !== token) userId = tapUserId(objectId);
		}
		return await withDiscordUid(userId, async () => {
			const image = signInAvatar(userId, login.avatar);
			try {
				await songInfo;
				const save = await switchBind(host, userId, token, resume.useGlobal);
				await noteTokenUser(userId, token);
				const player = playerFromSave(save);
				const ticket = await sealTapTicket(loginId, {
					id: userId,
					name: login.name || player.playerId || undefined,
					image: await image,
					proof: proofFor(userId, token),
				});
				return { ticket, ...player };
			} catch (err) {
				return failBind(err);
			}
		});
	} finally {
		await clearTapLogin(loginId);
	}
}

export function clearTapLogin(loginId: string) {
	return clearQrAt(LOGIN_KEY(loginId), LOGIN_LOCK(loginId));
}
