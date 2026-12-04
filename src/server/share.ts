import { randomBytes } from "node:crypto";
import { kvKey } from "@/phi/lib/const";
import { evictOldest } from "@/phi/lib/lru";
import { getDataHost } from "./data-host";

const SHARE = (slug: string) => kvKey("webShare", slug);
const SHARE_USER = (userId: string) => kvKey("webShareUser", userId);
const COMPARE = (slug: string) => kvKey("webCompare", slug);

const slugMem = new Map<string, { userId: string; at: number }>();
const SLUG_MEMO_MS = 60_000;
const SLUG_MEM_MAX = 2_000;

function rememberSlug(slug: string, userId: string) {
	slugMem.delete(slug);
	slugMem.set(slug, { userId, at: Date.now() });
	evictOldest(slugMem, SLUG_MEM_MAX);
}

export function resetShareMemForTest() {
	slugMem.clear();
}

export async function getShareSlug(
	userId: string,
): Promise<string | undefined> {
	const host = await getDataHost();
	return (await host.db.get(SHARE_USER(userId))) || undefined;
}

const SLUG_RE = /^[A-Za-z0-9_-]{8,21}$/;

export async function userIdForSlug(slug: string): Promise<string | undefined> {
	if (!SLUG_RE.test(slug)) return undefined;
	const host = await getDataHost();
	const hot = slugMem.get(slug);
	if (hot && Date.now() - hot.at < SLUG_MEMO_MS) {
		const pointed = host.db.pointed;
		if (!pointed) return hot.userId;
		const [slugChanged, userChanged] = await Promise.all([
			pointed(SHARE(slug)),
			pointed(SHARE_USER(hot.userId)),
		]);
		if (!slugChanged && !userChanged) return hot.userId;
	}
	const userId = (await host.db.get(SHARE(slug))) || undefined;
	const current = userId ? await host.db.get(SHARE_USER(userId)) : undefined;
	if (userId && current !== undefined && current !== slug) {
		slugMem.delete(slug);
		return undefined;
	}
	if (userId) rememberSlug(slug, userId);
	else slugMem.delete(slug);
	return userId;
}

export async function createShare(userId: string): Promise<string> {
	const host = await getDataHost();
	const existing = await host.db.get(SHARE_USER(userId));
	if (existing) return existing;
	const slug = randomBytes(9).toString("base64url");
	await Promise.all([
		host.db.set(SHARE(slug), userId),
		host.db.set(SHARE_USER(userId), slug),
	]);
	rememberSlug(slug, userId);
	return slug;
}

export async function revokeShare(userId: string): Promise<void> {
	const host = await getDataHost();
	const slug = await host.db.get(SHARE_USER(userId));
	if (slug) {
		slugMem.delete(slug);
		await Promise.all([
			host.db.set(SHARE_USER(userId), ""),
			host.db.del(SHARE(slug)),
			host.db.del(COMPARE(slug)),
		]);
	} else {
		await host.db.set(SHARE_USER(userId), "");
	}
	for (const [s, hit] of slugMem) if (hit.userId === userId) slugMem.delete(s);
}

export async function moveShare(from: string, to: string): Promise<void> {
	const host = await getDataHost();
	const [slug, dest] = await Promise.all([
		host.db.get(SHARE_USER(from)),
		host.db.get(SHARE_USER(to)),
	]);
	if (!slug) return;
	if (dest) return revokeShare(from);
	await Promise.all([
		host.db.set(SHARE(slug), to),
		host.db.set(SHARE_USER(to), slug),
		host.db.del(SHARE_USER(from)),
	]);
	rememberSlug(slug, to);
}

export async function getCompareOptIn(userId: string): Promise<boolean> {
	const slug = await getShareSlug(userId);
	if (!slug) return false;
	const host = await getDataHost();
	return (await host.db.get(COMPARE(slug))) === "1";
}

export async function setCompareOptIn(
	userId: string,
	on: boolean,
): Promise<"ok" | "no_share"> {
	const slug = await getShareSlug(userId);
	if (!slug) return "no_share";
	const host = await getDataHost();
	if (on) await host.db.set(COMPARE(slug), "1");
	else await host.db.del(COMPARE(slug));
	return "ok";
}

export async function comparableUser(
	slug: string,
): Promise<string | undefined> {
	if (!SLUG_RE.test(slug)) return undefined;
	const host = await getDataHost();
	const [userId, flag] = await Promise.all([
		userIdForSlug(slug),
		host.db.get(COMPARE(slug)),
	]);
	return userId && flag === "1" ? userId : undefined;
}
