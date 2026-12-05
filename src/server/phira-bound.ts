import {
	type PhiraBindSummary,
	type PhiraRecord,
	type PhiraSnapshot,
	parsePhiraRank,
	phiraAccPercent,
	phiraBestRecordsByChart,
	phiraRecordRks,
	phiraRoundDifficulty,
} from "@/lib/phira-account";
import {
	type RefreshSide,
	type RefreshSummary,
	refreshSummary,
} from "@/lib/refresh-summary";
import { kvKey } from "@/phi/lib/const";
import { runInBackground } from "./background";
import { sanitizeErrorDetail } from "./bind";
import { resolveCardEpoch, signCardEpoch } from "./bound";
import { dropUserPhiraCards, dropUserPhiraCommunityCards } from "./cache";
import {
	BYPASS_CACHE_COOLDOWN_MS,
	claimCooldown,
	cooldownRemaining,
	REFRESH_COOLDOWN_MS,
	retryAfterSec,
} from "./cooldown";
import { getDataHost } from "./data-host";
import { logger, withDiscordUid } from "./logger";
import { PhiraApiError, syncPhiraPlayer } from "./phira-api";

export type PhiraBindRecord = {
	phiraId: number;
	boundAt: number;
};

export type PhiraHistoryPoolItem = {
	chart: number;
	name: string;
	rank: string;
	difficulty: number;
	illustration: string;
};

export type PhiraHistorySnap = {
	t: number;
	rks: number;
	best: PhiraHistoryPoolItem[];
	recent: PhiraHistoryPoolItem[];
};

export type PhiraHistoryUpdate = {
	recordId: number;
	chartId: number;
	song: string;
	rank: string;
	difficulty: number;
	illustration: string;
	score: number;
	acc: number;
	fc: boolean;
	rks: number;
	time: string;
	prevScore?: number;
	prevAcc?: number;
	prevRks?: number;
	prevTime?: string;
};

export type PhiraHistory = {
	phiraId: number;
	rks: Array<{ date: string; value: number }>;
	snaps: PhiraHistorySnap[];
	updates: PhiraHistoryUpdate[];
};

export type PhiraBoundErr = {
	error:
		| "not_bound"
		| "already_bound"
		| "invalid_id"
		| "user_not_found"
		| "phira_rate_limited"
		| "phira_unavailable"
		| "refresh_cooldown"
		| "cache_bypass_cooldown"
		| "refresh_failed"
		| "bind_failed"
		| "unbind_failed"
		| "unknown_card"
		| "render_failed";
	status: number;
	retryAfter?: number;
	detail?: string;
};

export type PhiraBound = {
	bind: PhiraBindRecord;
	snapshot: PhiraSnapshot;
	history: PhiraHistory;
};

const MAX_RKS_POINTS = 120;
const MAX_SNAPS = 30;
const MAX_UPDATES = 80;
const RKS_SAMPLE_GAP_MS = 6 * 60 * 60 * 1000;

export function phiraBindKey(userId: string): string {
	return kvKey("phiraBind", userId);
}

export function phiraSnapshotKey(userId: string): string {
	return kvKey("phiraSnapshot", userId);
}

export function phiraHistoryKey(userId: string): string {
	return kvKey("phiraHistory", userId);
}

export function phiraRefreshKey(userId: string): string {
	return kvKey("phiraRefresh", userId);
}

export function phiraCardBustKey(userId: string): string {
	return kvKey("phiraCardBust", userId);
}

export function phiraCardEpochKey(userId: string): string {
	return kvKey("phiraCardEpoch", userId);
}

export function phiraEpochSubject(userId: string): string {
	return `phira:${userId}`;
}

export function signPhiraCardEpoch(userId: string, epoch: string): string {
	return signCardEpoch(phiraEpochSubject(userId), epoch);
}

export function resolvePhiraCardEpoch(
	requested: string | undefined,
	stored: string,
	userId: string,
): string {
	return resolveCardEpoch(requested, stored, phiraEpochSubject(userId));
}

export async function getPhiraCardEpoch(
	store: { get: (key: string) => Promise<unknown> },
	userId: string,
): Promise<string> {
	const raw = await store.get(phiraCardEpochKey(userId));
	return raw == null ? "" : String(raw);
}

function parseJson<T>(raw: string | null | undefined): T | null {
	if (!raw) return null;
	try {
		return JSON.parse(raw) as T;
	} catch {
		return null;
	}
}

export function summaryFromPhiraSnapshot(
	snapshot: PhiraSnapshot,
): PhiraBindSummary {
	return {
		id: snapshot.user.id,
		name: snapshot.user.name,
		rks: snapshot.user.rks,
		avatar: snapshot.user.avatar,
		lastSynced: snapshot.syncedAt,
	};
}

function poolItemsOf(
	snapshot: PhiraSnapshot,
	entries: PhiraSnapshot["pool"]["best"],
): PhiraHistoryPoolItem[] {
	return entries.map((e) => {
		const chart = snapshot.charts[String(e.chart)];
		return {
			chart: e.chart,
			name: chart?.name || `Chart #${e.chart}`,
			rank: parsePhiraRank(chart?.level).rank,
			difficulty: phiraRoundDifficulty(chart?.difficulty ?? 0),
			illustration: chart?.illustration ?? "",
		};
	});
}

function poolSignature(snap: PhiraHistorySnap): string {
	return `${snap.best.map((x) => x.chart).join(",")}|${snap.recent.map((x) => x.chart).join(",")}`;
}

function toHistoryUpdate(
	rec: PhiraRecord,
	snapshot: PhiraSnapshot,
	poolRksMap: Map<number, number>,
	prev?: PhiraRecord,
	prevRks?: number,
): PhiraHistoryUpdate {
	const chart = snapshot.charts[String(rec.chart)];
	const difficulty = phiraRoundDifficulty(chart?.difficulty ?? 0);
	const acc = phiraAccPercent(rec.accuracy);
	const rks = poolRksMap.get(rec.id) ?? phiraRecordRks(acc, difficulty);
	return {
		recordId: rec.id,
		chartId: rec.chart,
		song: chart?.name || `Chart #${rec.chart}`,
		rank: parsePhiraRank(chart?.level).rank,
		difficulty,
		illustration: chart?.illustration ?? "",
		score: rec.score,
		acc,
		fc: rec.fullCombo,
		rks,
		time: rec.time || snapshot.syncedAt,
		...(prev
			? {
					prevScore: prev.score,
					prevAcc: phiraAccPercent(prev.accuracy),
					prevRks:
						prevRks ??
						phiraRecordRks(phiraAccPercent(prev.accuracy), difficulty),
					prevTime: prev.time,
				}
			: {}),
	};
}

export function mergePhiraHistory(
	prev: PhiraHistory | null | undefined,
	prevSnap: PhiraSnapshot | null | undefined,
	nextSnap: PhiraSnapshot,
	freshRecords: PhiraRecord[],
): PhiraHistory {
	const base: PhiraHistory =
		prev && prev.phiraId === nextSnap.user.id
			? {
					phiraId: prev.phiraId,
					rks: [...(prev.rks ?? [])],
					snaps: [...(prev.snaps ?? [])],
					updates: [...(prev.updates ?? [])],
				}
			: {
					phiraId: nextSnap.user.id,
					rks: [],
					snaps: [],
					updates: [],
				};

	const nowMs = Date.parse(nextSnap.syncedAt) || Date.now();
	const lastRks = base.rks[base.rks.length - 1];
	const lastRksMs = lastRks ? Date.parse(lastRks.date) || 0 : 0;
	if (
		!lastRks ||
		Math.abs(lastRks.value - nextSnap.user.rks) >= 1e-4 ||
		nowMs - lastRksMs >= RKS_SAMPLE_GAP_MS
	) {
		base.rks.push({ date: nextSnap.syncedAt, value: nextSnap.user.rks });
		if (base.rks.length > MAX_RKS_POINTS) {
			base.rks = base.rks.slice(base.rks.length - MAX_RKS_POINTS);
		}
	}

	const newSnap: PhiraHistorySnap = {
		t: nowMs,
		rks: nextSnap.user.rks,
		best: poolItemsOf(nextSnap, nextSnap.pool.best),
		recent: poolItemsOf(nextSnap, nextSnap.pool.recent),
	};
	const lastSnap = base.snaps[base.snaps.length - 1];
	if (
		!lastSnap ||
		Math.abs(lastSnap.rks - newSnap.rks) >= 1e-4 ||
		poolSignature(lastSnap) !== poolSignature(newSnap)
	) {
		base.snaps.push(newSnap);
		if (base.snaps.length > MAX_SNAPS) {
			base.snaps = base.snaps.slice(base.snaps.length - MAX_SNAPS);
		}
	}

	const poolRksMap = new Map<number, number>();
	for (const e of [...nextSnap.pool.best, ...nextSnap.pool.recent]) {
		const existing = poolRksMap.get(e.record);
		if (existing == null || e.rks > existing) poolRksMap.set(e.record, e.rks);
	}

	const prevBestByChart =
		prevSnap && prevSnap.user.id === nextSnap.user.id
			? phiraBestRecordsByChart(prevSnap)
			: new Map<number, { record: PhiraRecord; poolRks?: number }>();

	const byRecId = new Map<number, PhiraHistoryUpdate>();
	for (const u of base.updates) {
		byRecId.set(u.recordId, u);
	}

	const candidates: PhiraRecord[] = [];
	if (freshRecords.length) {
		candidates.push(...freshRecords);
	} else if (!base.updates.length) {
		for (const e of [...nextSnap.pool.recent, ...nextSnap.pool.best]) {
			const rec = nextSnap.records[String(e.record)];
			if (rec) candidates.push(rec);
		}
	}

	for (const rec of candidates) {
		if (byRecId.has(rec.id)) continue;
		const oldBest = prevBestByChart.get(rec.chart);
		const prevRec =
			oldBest && oldBest.record.id !== rec.id ? oldBest.record : undefined;
		byRecId.set(
			rec.id,
			toHistoryUpdate(rec, nextSnap, poolRksMap, prevRec, oldBest?.poolRks),
		);
	}

	base.updates = [...byRecId.values()]
		.sort((a, b) => {
			const tb = Date.parse(b.time) || 0;
			const ta = Date.parse(a.time) || 0;
			if (tb !== ta) return tb - ta;
			return b.recordId - a.recordId;
		})
		.slice(0, MAX_UPDATES);

	return base;
}

function refreshSideFromPhira(snapshot: PhiraSnapshot): RefreshSide {
	const best = phiraBestRecordsByChart(snapshot);
	return {
		rev: snapshot.rev,
		rks: snapshot.user.rks,
		records: [...best.entries()].map(([chartId, { record }]) => ({
			id: String(chartId),
			rank: parsePhiraRank(snapshot.charts[String(chartId)]?.level).rank,
			acc: phiraAccPercent(record.accuracy),
			score: record.score,
			fc: record.fullCombo,
		})),
	};
}

function mapPhiraApiErr(
	err: unknown,
	fallback: "bind_failed" | "refresh_failed",
): PhiraBoundErr {
	if (err instanceof PhiraApiError) {
		if (err.code === "not_found") {
			return { error: "user_not_found", status: 404 };
		}
		if (err.code === "rate_limited") {
			return { error: "phira_rate_limited", status: 502 };
		}
		return {
			error: "phira_unavailable",
			status: 502,
			detail: sanitizeErrorDetail(err.message),
		};
	}
	const detail =
		err instanceof Error ? sanitizeErrorDetail(err.message) : undefined;
	return { error: fallback, status: 502, detail };
}

export async function getPhiraBind(
	userId: string,
): Promise<PhiraBindRecord | null> {
	const host = await getDataHost();
	const raw = await host.store.get(phiraBindKey(userId));
	const parsed = parseJson<PhiraBindRecord>(raw);
	return parsed && Number.isInteger(parsed.phiraId) && parsed.phiraId > 0
		? parsed
		: null;
}

export async function loadPhiraSummary(
	userId: string,
): Promise<PhiraBindSummary | null> {
	const host = await getDataHost();
	const [bindRaw, snapRaw] = await Promise.all([
		host.store.get(phiraBindKey(userId)),
		host.store.get(phiraSnapshotKey(userId)),
	]);
	const bind = parseJson<PhiraBindRecord>(bindRaw);
	if (!bind || !Number.isInteger(bind.phiraId) || bind.phiraId <= 0) {
		return null;
	}
	const snap = parseJson<PhiraSnapshot>(snapRaw);
	if (snap && snap.user?.id === bind.phiraId) {
		return summaryFromPhiraSnapshot(snap);
	}
	return {
		id: bind.phiraId,
		name: `Phira #${bind.phiraId}`,
		rks: 0,
		avatar: null,
	};
}

export async function loadPhiraBound(
	userId: string,
): Promise<PhiraBound | PhiraBoundErr> {
	return withDiscordUid(userId, () => loadPhiraBoundFor(userId));
}

async function loadPhiraBoundFor(
	userId: string,
): Promise<PhiraBound | PhiraBoundErr> {
	const host = await getDataHost();
	const [bindRaw, snapRaw, histRaw] = await Promise.all([
		host.store.get(phiraBindKey(userId)),
		host.store.get(phiraSnapshotKey(userId)),
		host.store.get(phiraHistoryKey(userId)),
	]);
	const bind = parseJson<PhiraBindRecord>(bindRaw);
	if (!bind || !Number.isInteger(bind.phiraId) || bind.phiraId <= 0) {
		return { error: "not_bound", status: 409 };
	}
	let snapshot = parseJson<PhiraSnapshot>(snapRaw);
	let history = parseJson<PhiraHistory>(histRaw);
	if (!snapshot || snapshot.user?.id !== bind.phiraId) {
		try {
			const synced = await syncPhiraPlayer(bind.phiraId);
			snapshot = synced.snapshot;
			history = mergePhiraHistory(history, null, snapshot, synced.freshRecords);
			await Promise.all([
				host.store.set(phiraSnapshotKey(userId), JSON.stringify(snapshot)),
				host.store.set(phiraHistoryKey(userId), JSON.stringify(history)),
			]);
		} catch (err) {
			return mapPhiraApiErr(err, "refresh_failed");
		}
	}
	if (!history || history.phiraId !== bind.phiraId) {
		history = mergePhiraHistory(null, null, snapshot, []);
	}
	return { bind, snapshot, history };
}

export async function bindPhiraAccount(
	userId: string,
	rawId: unknown,
): Promise<PhiraBindSummary | PhiraBoundErr> {
	return withDiscordUid(userId, () => bindPhiraAccountFor(userId, rawId));
}

async function bindPhiraAccountFor(
	userId: string,
	rawId: unknown,
): Promise<PhiraBindSummary | PhiraBoundErr> {
	const phiraId = Number(rawId);
	if (!Number.isInteger(phiraId) || phiraId <= 0 || phiraId > 2_147_483_647) {
		return { error: "invalid_id", status: 400 };
	}
	const host = await getDataHost();
	const existing = await getPhiraBind(userId);
	if (existing && existing.phiraId !== phiraId) {
		return { error: "already_bound", status: 409 };
	}
	try {
		const [prevSnapRaw, prevHistRaw] = await Promise.all([
			host.store.get(phiraSnapshotKey(userId)),
			host.store.get(phiraHistoryKey(userId)),
		]);
		const prevSnap = parseJson<PhiraSnapshot>(prevSnapRaw);
		const prevHist = parseJson<PhiraHistory>(prevHistRaw);
		const { snapshot, freshRecords } = await syncPhiraPlayer(phiraId, {
			prev: prevSnap?.user?.id === phiraId ? prevSnap : null,
		});
		const history = mergePhiraHistory(
			prevHist,
			prevSnap,
			snapshot,
			freshRecords,
		);
		const bindRecord: PhiraBindRecord = existing ?? {
			phiraId,
			boundAt: Date.now(),
		};
		await Promise.all([
			host.store.set(phiraBindKey(userId), JSON.stringify(bindRecord)),
			host.store.set(phiraSnapshotKey(userId), JSON.stringify(snapshot)),
			host.store.set(phiraHistoryKey(userId), JSON.stringify(history)),
		]);
		return summaryFromPhiraSnapshot(snapshot);
	} catch (err) {
		logger.warn(
			`phira bind failed for #${phiraId}: ${err instanceof Error ? err.message : err}`,
		);
		return mapPhiraApiErr(err, "bind_failed");
	}
}

export async function unbindPhiraAccount(
	userId: string,
): Promise<{ ok: true } | PhiraBoundErr> {
	return withDiscordUid(userId, () => unbindPhiraAccountFor(userId));
}

async function unbindPhiraAccountFor(
	userId: string,
): Promise<{ ok: true } | PhiraBoundErr> {
	const host = await getDataHost();
	const existing = await getPhiraBind(userId);
	if (!existing) return { error: "not_bound", status: 409 };
	try {
		await host.store.del(
			phiraBindKey(userId),
			phiraSnapshotKey(userId),
			phiraHistoryKey(userId),
			phiraRefreshKey(userId),
			phiraCardBustKey(userId),
			phiraCardEpochKey(userId),
			kvKey("phiraCommunitySnapshot", userId),
			kvKey("phiraCommunityManual", userId),
			kvKey("phiraCommunityRefresh", userId),
			kvKey("phiraCommunityCardBust", userId),
			kvKey("phiraCommunityCardEpoch", userId),
		);
		runInBackground(dropUserPhiraCards(userId));
		runInBackground(dropUserPhiraCommunityCards(userId));
		return { ok: true };
	} catch (err) {
		logger.error("phira unbind failed", err);
		return { error: "unbind_failed", status: 502 };
	}
}

export async function refreshPhiraAccount(userId: string): Promise<
	| {
			ok: true;
			lastSynced?: string;
			epoch: string;
			cooldownMs: number;
			summary: RefreshSummary | null;
	  }
	| PhiraBoundErr
> {
	return withDiscordUid(userId, () => refreshPhiraAccountFor(userId));
}

async function refreshPhiraAccountFor(userId: string): Promise<
	| {
			ok: true;
			lastSynced?: string;
			epoch: string;
			cooldownMs: number;
			summary: RefreshSummary | null;
	  }
	| PhiraBoundErr
> {
	const host = await getDataHost();
	const bind = await getPhiraBind(userId);
	if (!bind) return { error: "not_bound", status: 409 };
	const coolKey = phiraRefreshKey(userId);
	const claimed = await claimCooldown(host.store, coolKey, REFRESH_COOLDOWN_MS);
	if (!claimed.ok) {
		return {
			error: "refresh_cooldown",
			status: 429,
			retryAfter: retryAfterSec(claimed.remainMs),
		};
	}
	try {
		const [epoch, prevSnapRaw, prevHistRaw] = await Promise.all([
			getPhiraCardEpoch(host.store, userId),
			host.store.get(phiraSnapshotKey(userId)),
			host.store.get(phiraHistoryKey(userId)),
		]);
		const prevSnap = parseJson<PhiraSnapshot>(prevSnapRaw);
		const prevHist = parseJson<PhiraHistory>(prevHistRaw);
		const before =
			prevSnap && prevSnap.user?.id === bind.phiraId
				? refreshSideFromPhira(prevSnap)
				: null;

		const { snapshot, freshRecords } = await syncPhiraPlayer(bind.phiraId, {
			prev: prevSnap?.user?.id === bind.phiraId ? prevSnap : null,
		});
		const history = mergePhiraHistory(
			prevHist,
			prevSnap,
			snapshot,
			freshRecords,
		);
		await Promise.all([
			host.store.set(phiraSnapshotKey(userId), JSON.stringify(snapshot)),
			host.store.set(phiraHistoryKey(userId), JSON.stringify(history)),
		]);

		let summary: RefreshSummary | null = null;
		try {
			summary = refreshSummary(before, refreshSideFromPhira(snapshot));
		} catch {
			summary = null;
		}
		return {
			ok: true,
			lastSynced: snapshot.syncedAt,
			epoch: signPhiraCardEpoch(userId, epoch),
			cooldownMs: claimed.remainMs,
			summary,
		};
	} catch (err) {
		await host.store.del(coolKey).catch(() => 0);
		return mapPhiraApiErr(err, "refresh_failed");
	}
}

export async function bypassPhiraCardCache(
	userId: string,
): Promise<{ ok: true; epoch: string; cooldownMs: number } | PhiraBoundErr> {
	return withDiscordUid(userId, () => bypassPhiraCardCacheFor(userId));
}

async function bypassPhiraCardCacheFor(
	userId: string,
): Promise<{ ok: true; epoch: string; cooldownMs: number } | PhiraBoundErr> {
	const host = await getDataHost();
	const bind = await getPhiraBind(userId);
	if (!bind) return { error: "not_bound", status: 409 };
	const coolKey = phiraCardBustKey(userId);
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
	const epoch = String(Date.now());
	await host.store.set(phiraCardEpochKey(userId), epoch);
	runInBackground(dropUserPhiraCards(userId));
	return {
		ok: true,
		epoch: signPhiraCardEpoch(userId, epoch),
		cooldownMs: claimed.remainMs,
	};
}

export async function phiraRefreshCooldownRemaining(
	userId: string,
): Promise<number> {
	const host = await getDataHost();
	return cooldownRemaining(host.store, phiraRefreshKey(userId));
}
