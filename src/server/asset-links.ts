import { cookies } from "next/headers";
import { REFRESH_COOKIE, refreshToken } from "@/lib/asset-refresh";
import { ensureAssetVersions } from "./assets";
import { publicImageUrl, publicObjectUrl } from "./r2";

export type ObjectUrl = (key: string) => string | undefined;

export function hasRefreshCookie(headers: Headers): boolean {
	const raw = headers.get("cookie");
	if (!raw) return false;
	return raw.split(";").some((part) => {
		const [name, ...rest] = part.trim().split("=");
		return name === REFRESH_COOKIE && Boolean(refreshToken(rest.join("=")));
	});
}

async function visitorToken(): Promise<string | undefined> {
	try {
		return refreshToken((await cookies()).get(REFRESH_COOKIE)?.value);
	} catch {
		return undefined;
	}
}

export async function publicObjectUrls(): Promise<ObjectUrl> {
	await ensureAssetVersions();
	return (key) => publicObjectUrl(key);
}

export async function objectUrls(): Promise<ObjectUrl> {
	const [, token] = await Promise.all([ensureAssetVersions(), visitorToken()]);
	return (key) => publicObjectUrl(key, undefined, token);
}

export async function publicImageUrls(): Promise<ObjectUrl> {
	await ensureAssetVersions();
	return (key) => publicImageUrl(key);
}

export async function imageUrls(): Promise<ObjectUrl> {
	const [, token] = await Promise.all([ensureAssetVersions(), visitorToken()]);
	return (key) => publicImageUrl(key, undefined, token);
}
