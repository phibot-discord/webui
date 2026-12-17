import { createHmac, timingSafeEqual } from "node:crypto";
import {
	type RefreshSide,
	type RefreshSummary,
	refreshSummary,
} from "@/lib/refresh-summary";
import { kvKey } from "@/phi/lib/const";
import type { Save } from "@/phi/lib/save";
import { applySaveEdits } from "@/phi/lib/save-edits";
import { saveIdentity } from "@/phi/lib/saves";
import { warmB30Averages } from "@/phi/lib/score-avg";
import { isTapApiFailure, isTapRateLimited } from "@/phi/lib/tapapi";
import { noteTokenUser } from "./account-link";
import { runInBackground } from "./background";
import { dropUserCards } from "./cache";
import { cardEpochKey, getCardEpoch } from "./card-image-cache";
import {
	BYPASS_CACHE_COOLDOWN_MS,
	claimCooldown,
	cooldownRemaining,
	REFRESH_COOLDOWN_MS,
	retryAfterSec,
} from "./cooldown";
import type { DataHost } from "./data-host";
import { getDataHost } from "./data-host";
import { logger, withDiscordUid } from "./logger";
import { loadManual, manualSave } from "./manual";
import { getPracticeList } from "./practice-list";
import { ensureSongInfo } from "./song-info";

export type ErrorCode =
	| "not_bound"
	| "banned"
	| "no_save"
	| "refresh_cooldown"
	| "cache_bypass_cooldown"
	| "refresh_failed"
	| "tapapi_unavailable"
	| "tapapi_rate_limited"
	| "unauthorized"
	| "unknown_card"
	| "rate_limit"
	| "share_not_found"
	| "render_failed";

export type BoundErr = {
	error: ErrorCode;
	status: number;
	retryAfter?: number;
	detail?: string;
};

export function saveRevision(save: Save): string {
	const base = saveIdentity(save.saveInfo);
	return save.handEntered ? `${base}|h${save.handEntered.rev}` : base;
}

function refreshSide(save: Save): RefreshSide {
	const rks = save.saveInfo.summary?.rankingScore;
	return {
		rev: saveRevision(save),
		rks: typeof rks === "number" ? rks : null,
		records: save.getRecord().map((r) => ({
			id: r.id,
			rank: r.rank,
			acc: r.acc,
			score: r.score,
			fc: r.fc,
		})),
	};
}

export function lastSyncedIso(save: Save): string | undefined {
	const iso =
		save.saveInfo?.modifiedAt?.iso || save.saveInfo?.summary?.updatedAt;
	if (!iso) return undefined;
	const d = iso instanceof Date ? iso : new Date(String(iso));
	return Number.isFinite(d.getTime()) ? d.toISOString() : String(iso);
}

export type PlayerSummary = {
	playerId: string;
	rks?: number;
	lastSynced?: string;
};

export function playerFromSave(save: Save): PlayerSummary {
	const rks = save.saveInfo.summary?.rankingScore;
	return {
		playerId: String(save.saveInfo.PlayerId || ""),
		rks: typeof rks === "number" ? rks : undefined,
		lastSynced: lastSyncedIso(save),
	};
}

const EPOCH_LABEL = "phi-card-epoch";
const EPOCH_DIGITS = /^\d{10,16}$/;
const epochKeys = new Map<string, Buffer>();

function epochKey(): Buffer | undefined {
	const secret = process.env.AUTH_SECRET?.trim();
	if (!secret) return undefined;
	const known = epochKeys.get(secret);
	if (known) return known;
	const key = createHmac("sha256", secret).update(EPOCH_LABEL).digest();
	epochKeys.clear();
	epochKeys.set(secret, key);
	return key;
}

function epochSignature(key: Buffer, userId: string, epoch: string): string {
	return createHmac("sha256", key)
		.update(`${userId}\n${epoch}`)
		.digest()
		.subarray(0, 16)
		.toString("base64url");
}

export function signCardEpoch(userId: string, epoch: string): string {
	const key = epochKey();
	if (!key || !EPOCH_DIGITS.test(epoch)) return epoch;
	return `${epoch}.${epochSignature(key, userId, epoch)}`;
}

export function resolveCardEpoch(
	requested: string | undefined,
	stored: string,
	userId: string,
): string {
	const token = requested?.trim() ?? "";
	const cut = token.indexOf(".");
	const epoch = token.slice(0, cut);
	const key = epochKey();
	if (cut < 0 || !key || !EPOCH_DIGITS.test(epoch)) return stored;
	const got = Buffer.from(token.slice(cut + 1));
	const want = Buffer.from(epochSignature(key, userId, epoch));
	return got.length === want.length && timingSafeEqual(got, want)
		? epoch
		: stored;
}

export { getCardEpoch };

export type Bound = {
	save: Save;
	token: string;
	manual?: true;
};

export type LoadBoundOpts = { memo?: boolean };

export async function loadBound(
	host: DataHost,
	userId: string,
	opts: LoadBoundOpts = {},
): Promise<Bound | BoundErr> {
	return withDiscordUid(userId, () => loadBoundFor(host, userId, opts));
}

async function loadBoundFor(
	host: DataHost,
	userId: string,
	opts: LoadBoundOpts,
): Promise<Bound | BoundErr> {
	const memo = { memo: opts.memo === true };
	const [, token] = await Promise.all([
		ensureSongInfo(),
		memo.memo
			? host.lib.getBoundToken(host.rt, userId)
			: host.lib.getToken(host.rt, userId),
	]);
	if (!token) {
		const manual = await loadManual(host.db, userId, memo);
		if (manual) {
			return {
				save: manualSave(host.rt, manual, userId),
				token: "",
				manual: true,
			};
		}
		logger.info("session token miss");
		return { error: "not_bound", status: 409 };
	}
	const [banned, save] = await Promise.all([
		host.rt.store.isSessionTokenBanned(token),
		host.lib.loadSaveByToken(host.rt, host.db, token, memo),
	]);
	if (banned) {
		return { error: "banned", status: 403 };
	}
	if (!save) {
		return { error: "no_save", status: 409 };
	}
	applySaveEdits(save);
	return { save, token };
}

async function bumpCardEpoch(
	store: { set: (key: string, value: string) => Promise<unknown> },
	userId: string,
) {
	const epoch = String(Date.now());
	await store.set(cardEpochKey(userId), epoch);
	return epoch;
}

export async function refreshSave(userId: string): Promise<
	| {
			ok: true;
			lastSynced?: string;
			epoch: string;
			cooldownMs: number;
			summary: RefreshSummary | null;
	  }
	| BoundErr
> {
	return withDiscordUid(userId, () => refreshSaveFor(userId));
}

async function refreshSaveFor(userId: string): Promise<
	| {
			ok: true;
			lastSynced?: string;
			epoch: string;
			cooldownMs: number;
			summary: RefreshSummary | null;
	  }
	| BoundErr
> {
	const host = await getDataHost();
	const songInfo = ensureSongInfo();
	songInfo.catch(() => undefined);
	const token = await host.lib.getToken(host.rt, userId);
	if (!token) return { error: "not_bound", status: 409 };
	if (await host.rt.store.isSessionTokenBanned(token)) {
		return { error: "banned", status: 403 };
	}
	const coolKey = kvKey("webRefresh", userId);
	const claimed = await claimCooldown(host.store, coolKey, REFRESH_COOLDOWN_MS);
	if (!claimed.ok) {
		return {
			error: "refresh_cooldown",
			status: 429,
			retryAfter: retryAfterSec(claimed.remainMs),
		};
	}
	try {
		const epochJob = getCardEpoch(host.store, userId);
		epochJob.catch(() => undefined);
		await songInfo;
		const before = await Promise.resolve()
			.then(() =>
				host.lib.loadSaveByToken(host.rt, host.db, token, { memo: true }),
			)
			.then(
				(old) => (old ? refreshSide(old) : null),
				() => null,
			);
		const practiceJob = getPracticeList(userId).catch(() => []);
		const save = await host.lib.updateSave(host.rt, host.db, userId, {
			bound: token,
		});
		let summary: RefreshSummary | null = null;
		try {
			summary = refreshSummary(before, refreshSide(save), await practiceJob);
		} catch {
			summary = null;
		}
		if (summary?.kind !== "same") {
			runInBackground(warmB30Averages(host.db, userId, save), (err) =>
				logger.warn(
					`averages not warmed: ${err instanceof Error ? err.message : err}`,
				),
			);
		}
		await noteTokenUser(userId, token);
		const epoch = await epochJob;
		return {
			ok: true,
			lastSynced: lastSyncedIso(save),
			epoch: signCardEpoch(userId, epoch),
			cooldownMs: claimed.remainMs,
			summary,
		};
	} catch (err) {
		await host.store.del(coolKey).catch(() => 0);
		if (isTapRateLimited(err)) {
			return { error: "tapapi_rate_limited", status: 502 };
		}
		if (isTapApiFailure(err)) {
			return { error: "tapapi_unavailable", status: 502 };
		}
		const detail = err instanceof Error ? err.message : undefined;
		return { error: "refresh_failed", status: 502, detail };
	}
}

export async function bypassCardCache(
	userId: string,
): Promise<{ ok: true; epoch: string; cooldownMs: number } | BoundErr> {
	return withDiscordUid(userId, () => bypassCardCacheFor(userId));
}

async function bypassCardCacheFor(
	userId: string,
): Promise<{ ok: true; epoch: string; cooldownMs: number } | BoundErr> {
	const host = await getDataHost();
	const bound = await loadBound(host, userId);
	if ("error" in bound) return bound;
	const coolKey = kvKey("webCardBust", userId);
	const claimed = await claimCooldown(
		host.store,
		coolKey,
		BYPASS_CACHE_COOLDOWN_MS,
	);
	if (!claimed.ok) {
		return {
			error: "cache_bypass_cooldown",
			status: 429,
			retryAfter: retryAfterSec(claimed.remainMs),
		};
	}
	const epoch = await bumpCardEpoch(host.store, userId);
	runInBackground(dropUserCards(userId));
	return {
		ok: true,
		epoch: signCardEpoch(userId, epoch),
		cooldownMs: claimed.remainMs,
	};
}

export async function refreshCooldownRemaining(
	userId: string,
): Promise<number> {
	const host = await getDataHost();
	return cooldownRemaining(host.store, kvKey("webRefresh", userId));
}
