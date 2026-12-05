"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { sessionUserId, signIn, signOut } from "@/auth";
import { requestLocaleHref, requestSignInHref } from "@/i18n/request";
import { withBoundAuthUrl } from "@/lib/auth-url";
import { safeNext } from "@/lib/safe-next";
import {
	DISCORD_LINK_COOKIE,
	DISCORD_LINK_TTL_S,
	isSecureRequest,
	isTapUserId,
	sealDiscordLink,
	TAP_LOGIN_COOKIE,
} from "@/server/auth-tickets";

export async function signOutAction() {
	const jar = await cookies();
	jar.delete(DISCORD_LINK_COOKIE);
	const redirectTo = await requestLocaleHref("/");
	await withBoundAuthUrl(await headers(), () => signOut({ redirectTo }));
}

export async function signInDiscord(formData: FormData) {
	const jar = await cookies();
	jar.delete(DISCORD_LINK_COOKIE);
	await withBoundAuthUrl(await headers(), () =>
		signIn("discord", {
			redirectTo: safeNext(String(formData.get("next") || "")),
		}),
	);
}

export type TapSignInState = { failed: boolean };

export async function signInTaptap(
	_prev: TapSignInState,
	formData: FormData,
): Promise<TapSignInState> {
	const jar = await cookies();
	try {
		await withBoundAuthUrl(await headers(), () =>
			signIn("taptap", {
				ticket: String(formData.get("ticket") || ""),
				redirectTo: safeNext(String(formData.get("next") || "")),
			}),
		);
	} catch (err) {
		if (!(err instanceof AuthError)) throw err;
		return { failed: true };
	} finally {
		jar.delete(TAP_LOGIN_COOKIE);
		jar.delete(DISCORD_LINK_COOKIE);
	}
	return { failed: false };
}

export async function linkDiscord() {
	const userId = await sessionUserId();
	if (!userId) redirect(await requestSignInHref("/account"));
	if (!isTapUserId(userId)) redirect(await requestLocaleHref("/account"));
	const hdrs = await headers();
	const jar = await cookies();
	jar.set(DISCORD_LINK_COOKIE, await sealDiscordLink(userId), {
		path: "/",
		maxAge: DISCORD_LINK_TTL_S,
		httpOnly: true,
		sameSite: "lax",
		secure: isSecureRequest(hdrs),
	});
	const redirectTo = await requestLocaleHref("/account?linked=discord");
	await withBoundAuthUrl(hdrs, () => signIn("discord", { redirectTo }));
}
