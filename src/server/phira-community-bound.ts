import { createHash } from "node:crypto";
import {
	type PhiraChart,
	type PhiraRecord,
	type PhiraUser,
	phiraAccPercent,
} from "@/lib/phira-account";
import {
	type CommunityManualScore,
	type CommunityManualStore,
	type CommunitySnapshot,
	type CommunitySuonasiManual,
	computeCommunityPool,
	manualStoreDigestInput,
	normalizeManualScore,
	pickBetterPhiraRecord,
	pruneCommunityScores,
	resolveCommunityEntries,
	type SuonasiCatalog,
} from "@/lib/phira-community";
import {
	type RefreshSide,
	type RefreshSummary,
	refreshSummary,
} from "@/lib/refresh-summary";
import { kvKey } from "@/phi/lib/const";
import { runInBackground } from "./background";
import { sanitizeErrorDetail } from "./bind";
import { resolveCardEpoch, signCardEpoch } from "./bound";
import { dropUserPhiraCommunityCards } from "./cache";
import {
	BYPASS_CACHE_COOLDOWN_MS,
	claimCooldown,
	cooldownRemaining,
	REFRESH_COOLDOWN_MS,
	retryAfterSec,
} from "./cooldown";
import { getDataHost } from "./data-host";
import { logger, withDiscordUid } from "./logger";
import {
	fetchPhiraChartsByIds,
	fetchPhiraPlayerChartRecords,
	fetchPhiraRecordsByIds,
	fetchPhiraUser,
	PhiraApiError,
} from "./phira-api";
import { getPhiraBind, type PhiraBindRecord } from "./phira-bound";
import { poolAll } from "./pool";
import {
	fetchSuonasiCatalog,
	fetchSuonasiPlayerScores,
	SuonasiApiError,
} from "./suonasi-api";

const SCAN_CONCURRENCY = 16;
const SCAN_BUDGET_MS = 65_000;

export type PhiraCommunityErr = {
	error:
		| "not_bound"
		| "user_not_found"
		| "phira_rate_limited"
		| "phira_unavailable"
		| "suonasi_not_configured"
		| "suonasi_unavailable"
		| "refresh_cooldown"
		| "cache_bypass_cooldown"
		| "refresh_failed"
		| "unknown_card"
		| "render_failed"
		| "invalid_input";
	status: number;
	retryAfter?: number;
	detail?: string;
};

export type CommunityBound = {
	bind: PhiraBindRecord;
	catalog: SuonasiCatalog;
	snapshot: CommunitySnapshot;
	manual: CommunityManualStore | null;
};

export function communitySnapshotKey(userId: string): string {
	return kvKey("phiraCommunitySnapshot", userId);
}

export function communityManualKey(userId: string): string {
	return kvKey("phiraCommunityManual", userId);
}

export function communityRefreshKey(userId: string): string {
	return kvKey("phiraCommunityRefresh", userId);
}

export function communityCardBustKey(userId: string): string {
	return kvKey("phiraCommunityCardBust", userId);
}

export function communityCardEpochKey(userId: string): string {
	return kvKey("phiraCommunityCardEpoch", userId);
}

export function communityEpochSubject(userId: string): string {
	return `phira-community:${userId}`;
}

export function signCommunityCardEpoch(userId: string, epoch: string): string {
	return signCardEpoch(communityEpochSubject(userId), epoch);
}

export function resolveCommunityCardEpoch(
	requested: string | undefined,
	stored: string,
	userId: string,
): string {
	return resolveCardEpoch(requested, stored, communityEpochSubject(userId));
}

export async function getCommunityCardEpoch(
	store: { get: (key: string) => Promise<unknown> },
	userId: string,
): Promise<string> {
	const raw = await store.get(communityCardEpochKey(userId));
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

export function computeCommunityRev(input: {
	user: PhiraUser;
	catalogRevision: number;
	onlineRecords: Record<string, PhiraRecord>;
	suonasiManuals: Record<string, CommunitySuonasiManual>;
}): string {
	const recs = Object.entries(input.onlineRecords)
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.map(([k, r]) => [
			k,
			r.id,
			r.score,
			Math.round(r.accuracy * 1e6),
			r.fullCombo ? 1 : 0,
			r.good,
			r.bad,
			r.miss,
		]);
	const manuals = Object.entries(input.suonasiManuals)
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.map(([k, m]) => [k, m.score, Math.round(m.accuracy * 1e4)]);
	const payload = {
		id: input.user.id,
		name: input.user.name,
		avatar: input.user.avatar,
		catRev: input.catalogRevision,
		recs,
		manuals,
	};
	return createHash("sha256")
		.update(JSON.stringify(payload))
		.digest("hex")
		.slice(0, 20);
}

export function computeCommunityManualHash(
	phiraId: number,
	manual: CommunityManualStore | null | undefined,
): string {
	const raw = manualStoreDigestInput(phiraId, manual);
	if (!raw) return "0";
	return createHash("sha256").update(raw).digest("hex").slice(0, 14);
}

export function mapCommunityApiErr(
	err: unknown,
	fallback: "refresh_failed" = "refresh_failed",
): PhiraCommunityErr {
	if (err instanceof SuonasiApiError) {
		if (err.code === "not_configured") {
			return { error: "suonasi_not_configured", status: 503 };
		}
		return {
			error: "suonasi_unavailable",
			status: 502,
			detail: sanitizeErrorDetail(err.message),
		};
	}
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
	return {
		error: fallback,
		status: 502,
		detail: err instanceof Error ? sanitizeErrorDetail(err.message) : undefined,
	};
}

export async function getCommunitySnapshot(
	userId: string,
	phiraId: number,
): Promise<CommunitySnapshot | null> {
	const host = await getDataHost();
	const raw = await host.store.get(communitySnapshotKey(userId));
	const parsed = parseJson<CommunitySnapshot>(raw);
	return parsed && parsed.user?.id === phiraId ? parsed : null;
}

export async function getCommunityManualStore(
	userId: string,
	phiraId: number,
): Promise<CommunityManualStore | null> {
	const host = await getDataHost();
	const raw = await host.store.get(communityManualKey(userId));
	const parsed = parseJson<CommunityManualStore>(raw);
	return parsed && parsed.phiraId === phiraId ? parsed : null;
}

export async function mergeCommunityOnlineCharts(
	userId: string,
	phiraId: number,
	charts: readonly PhiraChart[],
): Promise<void> {
	if (!charts.length) return;
	try {
		const host = await getDataHost();
		const key = communitySnapshotKey(userId);
		const raw = await host.store.get(key);
		const parsed = parseJson<CommunitySnapshot>(raw);
		if (!parsed || parsed.user?.id !== phiraId) return;
		const nextCharts: Record<string, PhiraChart> = { ...parsed.onlineCharts };
		let added = 0;
		for (const chart of charts) {
			const cid = String(chart.id);
			if (!nextCharts[cid]) {
				nextCharts[cid] = chart;
				added += 1;
			}
		}
		if (!added) return;
		await host.store.set(
			key,
			JSON.stringify({ ...parsed, onlineCharts: nextCharts }),
		);
	} catch (err) {
		logger.warn(
			`phira community chart backfill save failed for #${phiraId}: ${err instanceof Error ? err.message : err}`,
		);
	}
}

function refreshSideFromCommunity(
	catalog: SuonasiCatalog,
	snapshot: CommunitySnapshot,
	manual: CommunityManualStore | null,
): RefreshSide {
	const entries = resolveCommunityEntries(catalog, snapshot, manual);
	const pool = computeCommunityPool(entries);
	return {
		rev: snapshot.rev,
		rks: pool.rks,
		records: entries.map((e) => ({
			id: e.chart.id,
			rank: e.rank,
			acc: e.acc,
			score: e.score,
			fc: e.fullCombo,
		})),
	};
}

export type SyncProgress = {
	phase: "catalog" | "scanning" | "charts" | "done";
	scanned: number;
	total: number;
	found: number;
};

type SyncResult =
	| {
			bind: PhiraBindRecord;
			catalog: SuonasiCatalog;
			snapshot: CommunitySnapshot;
			manual: CommunityManualStore | null;
			summary: RefreshSummary | null;
	  }
	| PhiraCommunityErr;

const syncInflight = new Map<string, Promise<SyncResult>>();

export async function syncPhiraCommunity(
	userId: string,
	opts: {
		forceCatalog?: boolean;
		respectCooldown?: boolean;
		onProgress?: (p: SyncProgress) => void;
		signal?: AbortSignal;
	} = {},
): Promise<SyncResult> {
	return withDiscordUid(userId, () => syncPhiraCommunityDeduped(userId, opts));
}

function syncPhiraCommunityDeduped(
	userId: string,
	opts: {
		forceCatalog?: boolean;
		respectCooldown?: boolean;
		onProgress?: (p: SyncProgress) => void;
		signal?: AbortSignal;
	},
): Promise<SyncResult> {
	const existing = syncInflight.get(userId);
	if (existing) return existing;
	const job = syncPhiraCommunityFor(userId, opts).finally(() => {
		if (syncInflight.get(userId) === job) syncInflight.delete(userId);
	});
	syncInflight.set(userId, job);
	return job;
}

async function syncPhiraCommunityFor(
	userId: string,
	opts: {
		forceCatalog?: boolean;
		respectCooldown?: boolean;
		onProgress?: (p: SyncProgress) => void;
		signal?: AbortSignal;
	},
): Promise<SyncResult> {
	const bind = await getPhiraBind(userId);
	if (!bind) return { error: "not_bound", status: 409 };
	const phiraId = bind.phiraId;

	const host = await getDataHost();
	const [prevSnapRaw, manualRaw] = await Promise.all([
		host.store.get(communitySnapshotKey(userId)),
		host.store.get(communityManualKey(userId)),
	]);
	const prevSnapParsed = parseJson<CommunitySnapshot>(prevSnapRaw);
	const prevSnap = prevSnapParsed?.user?.id === phiraId ? prevSnapParsed : null;
	const manualParsed = parseJson<CommunityManualStore>(manualRaw);
	const manual = manualParsed?.phiraId === phiraId ? manualParsed : null;

	opts.onProgress?.({ phase: "catalog", scanned: 0, total: 0, found: 0 });

	let catalog: SuonasiCatalog;
	let user: PhiraUser | null;
	let suonasiScores:
		| Awaited<ReturnType<typeof fetchSuonasiPlayerScores>>
		| undefined;

	try {
		const scoresJob = fetchSuonasiPlayerScores(phiraId).catch((err) => {
			logger.warn(
				`suonasi score history failed for #${phiraId}: ${err instanceof Error ? err.message : err}`,
			);
			return undefined;
		});
		[catalog, user] = await Promise.all([
			fetchSuonasiCatalog({ force: opts.forceCatalog }),
			fetchPhiraUser(phiraId),
		]);
		suonasiScores = await (catalog.stale
			? Promise.race([scoresJob, undefined])
			: scoresJob);
	} catch (err) {
		return mapCommunityApiErr(err);
	}

	if (!user) {
		return { error: "user_not_found", status: 404 };
	}

	if (
		opts.respectCooldown &&
		prevSnap &&
		!prevSnap.partial &&
		prevSnap.catalogRevision === catalog.revision &&
		Date.now() - Date.parse(prevSnap.syncedAt) < REFRESH_COOLDOWN_MS
	) {
		opts.onProgress?.({
			phase: "done",
			scanned: prevSnap.scannedCharts,
			total: prevSnap.totalOnlineCharts,
			found: Object.keys(prevSnap.onlineRecords).length,
		});
		return { bind, catalog, snapshot: prevSnap, manual, summary: null };
	}

	const onlineCatalogCharts = catalog.charts
		.filter(
			(c) => !c.isOffline && c.onlineChartId != null && (c.difficulty ?? 0) > 0,
		)
		.sort((a, b) => (b.difficulty ?? 0) - (a.difficulty ?? 0));

	const onlineRecords = new Map<string, PhiraRecord>();
	const catalogOnlineIds = new Set(onlineCatalogCharts.map((c) => c.id));
	if (prevSnap) {
		for (const [cid, rec] of Object.entries(prevSnap.onlineRecords)) {
			if (catalogOnlineIds.has(cid)) {
				onlineRecords.set(cid, rec);
			}
		}
	}

	const total = onlineCatalogCharts.length;
	let scanned = 0;
	let found = 0;
	let rateLimited = false;
	let partial = false;
	const scanStarted = Date.now();
	let lastEmit = 0;

	opts.onProgress?.({ phase: "scanning", scanned: 0, total, found: 0 });

	await poolAll(onlineCatalogCharts, SCAN_CONCURRENCY, async (chart) => {
		if (opts.signal?.aborted) {
			partial = true;
			return;
		}
		if (rateLimited) {
			partial = true;
			return;
		}
		if (Date.now() - scanStarted > SCAN_BUDGET_MS) {
			partial = true;
			return;
		}
		const chartNum = chart.onlineChartId!;
		try {
			const recs = await fetchPhiraPlayerChartRecords(
				phiraId,
				chartNum,
				undefined,
				opts.signal,
			);
			scanned += 1;
			if (recs.length > 0) {
				let best = recs[0]!;
				for (let i = 1; i < recs.length; i++) {
					best = pickBetterPhiraRecord(best, recs[i]!);
				}
				const existing = onlineRecords.get(chart.id);
				onlineRecords.set(
					chart.id,
					existing ? pickBetterPhiraRecord(existing, best) : best,
				);
				found += 1;
			} else {
				onlineRecords.delete(chart.id);
			}
		} catch (err) {
			if (err instanceof PhiraApiError && err.code === "rate_limited") {
				rateLimited = true;
				partial = true;
				logger.warn(
					`phira community scan rate-limited at ${scanned}/${total} for #${phiraId}`,
				);
			} else {
				partial = true;
			}
		}
		const now = Date.now();
		if (now - lastEmit >= 250 || scanned === total) {
			lastEmit = now;
			opts.onProgress?.({ phase: "scanning", scanned, total, found });
		}
	});

	if (suonasiScores?.phiraRecords.length) {
		const missingRecIds: number[] = [];
		for (const sr of suonasiScores.phiraRecords) {
			if (!catalogOnlineIds.has(sr.chartId)) continue;
			const cur = onlineRecords.get(sr.chartId);
			if (!cur || sr.accuracy > phiraAccPercent(cur.accuracy) + 1e-6) {
				missingRecIds.push(sr.phiraRecordId);
			}
		}
		if (missingRecIds.length) {
			const extraRecs = await fetchPhiraRecordsByIds(missingRecIds).catch(
				() => [] as PhiraRecord[],
			);
			for (const rec of extraRecs) {
				const cid = String(rec.chart);
				if (!catalogOnlineIds.has(cid)) continue;
				const cur = onlineRecords.get(cid);
				onlineRecords.set(cid, cur ? pickBetterPhiraRecord(cur, rec) : rec);
			}
		}
	}

	opts.onProgress?.({
		phase: "charts",
		scanned,
		total,
		found: onlineRecords.size,
	});

	const onlineChartsMap = new Map<string, PhiraChart>();
	if (prevSnap) {
		for (const [cid, chart] of Object.entries(prevSnap.onlineCharts)) {
			if (onlineRecords.has(cid)) {
				onlineChartsMap.set(cid, chart);
			}
		}
	}
	const needChartIds = [...onlineRecords.keys()]
		.filter((cid) => !onlineChartsMap.has(cid))
		.map((cid) => Number(cid))
		.filter((n) => Number.isInteger(n) && n > 0);

	if (needChartIds.length) {
		const failedIds = new Set<number>();
		const fetched = await fetchPhiraChartsByIds(
			needChartIds,
			undefined,
			undefined,
			{
				onChunkError: (chunk) => {
					for (const id of chunk) failedIds.add(id);
				},
			},
		).catch((err) => {
			logger.warn(
				`phira community chart metadata fetch failed for #${phiraId}: ${err instanceof Error ? err.message : err}`,
			);
			return [] as PhiraChart[];
		});
		for (const c of fetched) {
			onlineChartsMap.set(String(c.id), c);
			failedIds.delete(c.id);
		}
		if (failedIds.size > 0) {
			const retried = await fetchPhiraChartsByIds([...failedIds]).catch(
				() => [] as PhiraChart[],
			);
			for (const c of retried) {
				onlineChartsMap.set(String(c.id), c);
			}
		}
	}

	const offlineIds = new Set(
		catalog.charts.filter((c) => c.isOffline).map((c) => c.id),
	);
	const suonasiManuals: Record<string, CommunitySuonasiManual> = {};
	if (suonasiScores) {
		for (const [cid, m] of Object.entries(suonasiScores.manualRecords)) {
			if (offlineIds.has(cid)) suonasiManuals[cid] = m;
		}
	} else if (prevSnap) {
		for (const [cid, m] of Object.entries(prevSnap.suonasiManuals)) {
			if (offlineIds.has(cid)) suonasiManuals[cid] = m;
		}
	}

	const recordsObj = Object.fromEntries(onlineRecords);
	const chartsObj = Object.fromEntries(onlineChartsMap);
	const snapshot: CommunitySnapshot = {
		user,
		catalogRevision: catalog.revision,
		catalogVersion: catalog.version,
		onlineRecords: recordsObj,
		onlineCharts: chartsObj,
		suonasiManuals,
		scannedCharts: scanned,
		totalOnlineCharts: total,
		...(partial ? { partial: true } : {}),
		syncedAt: new Date().toISOString(),
		rev: computeCommunityRev({
			user,
			catalogRevision: catalog.revision,
			onlineRecords: recordsObj,
			suonasiManuals,
		}),
	};

	const before = prevSnap
		? refreshSideFromCommunity(catalog, prevSnap, manual)
		: null;
	let nextManual = manual;
	if (!(opts.signal?.aborted && prevSnap && !prevSnap.partial)) {
		await host.store.set(
			communitySnapshotKey(userId),
			JSON.stringify(snapshot),
		);
		nextManual = await pruneManualAfterSync(userId, catalog, snapshot, manual);
	}

	let summary: RefreshSummary | null = null;
	try {
		summary = refreshSummary(
			before,
			refreshSideFromCommunity(catalog, snapshot, nextManual),
		);
	} catch {
		summary = null;
	}

	opts.onProgress?.({
		phase: "done",
		scanned,
		total,
		found: onlineRecords.size,
	});

	return { bind, catalog, snapshot, manual: nextManual, summary };
}

async function pruneManualAfterSync(
	userId: string,
	catalog: SuonasiCatalog,
	snapshot: CommunitySnapshot,
	manual: CommunityManualStore | null,
): Promise<CommunityManualStore | null> {
	if (!manual) return manual;
	const pruned = pruneCommunityScores(catalog, snapshot, manual.scores);
	if (!pruned.removed.length) return manual;
	const next: CommunityManualStore = { ...manual, scores: pruned.scores };
	try {
		const host = await getDataHost();
		await host.store.set(communityManualKey(userId), JSON.stringify(next));
		logger.info(
			`phira community dropped ${pruned.removed.length} manual scores matched by sync`,
		);
		return next;
	} catch (err) {
		logger.warn(
			`phira community manual prune not saved: ${err instanceof Error ? err.message : err}`,
		);
		return manual;
	}
}

export async function loadCommunityBound(
	userId: string,
): Promise<CommunityBound | PhiraCommunityErr> {
	return withDiscordUid(userId, () => loadCommunityBoundFor(userId));
}

async function loadCommunityBoundFor(
	userId: string,
): Promise<CommunityBound | PhiraCommunityErr> {
	const bind = await getPhiraBind(userId);
	if (!bind) return { error: "not_bound", status: 409 };

	const host = await getDataHost();
	const [catalogRes, snapRaw, manualRaw] = await Promise.all([
		fetchSuonasiCatalog().catch((err) => err as unknown),
		host.store.get(communitySnapshotKey(userId)),
		host.store.get(communityManualKey(userId)),
	]);
	if (catalogRes instanceof Error) {
		return mapCommunityApiErr(catalogRes);
	}
	const catalog = catalogRes as SuonasiCatalog;
	const parsedSnap = parseJson<CommunitySnapshot>(snapRaw);
	const parsedManual = parseJson<CommunityManualStore>(manualRaw);
	const manual = parsedManual?.phiraId === bind.phiraId ? parsedManual : null;

	if (parsedSnap && parsedSnap.user?.id === bind.phiraId) {
		return { bind, catalog, snapshot: parsedSnap, manual };
	}

	const synced = await syncPhiraCommunityDeduped(userId, {});
	if ("error" in synced) return synced;
	return {
		bind: synced.bind,
		catalog: synced.catalog,
		snapshot: synced.snapshot,
		manual: synced.manual,
	};
}

export async function saveCommunityManualScores(
	userId: string,
	rawScores: Record<string, { score: unknown; accuracy: unknown } | null>,
): Promise<
	| {
			ok: true;
			rks: number | null;
			enteredCount: number;
			dropped: number;
			updatedAt: string;
	  }
	| PhiraCommunityErr
> {
	return withDiscordUid(userId, () =>
		saveCommunityManualScoresFor(userId, rawScores),
	);
}

async function saveCommunityManualScoresFor(
	userId: string,
	rawScores: Record<string, { score: unknown; accuracy: unknown } | null>,
): Promise<
	| {
			ok: true;
			rks: number | null;
			enteredCount: number;
			dropped: number;
			updatedAt: string;
	  }
	| PhiraCommunityErr
> {
	const bind = await getPhiraBind(userId);
	if (!bind) return { error: "not_bound", status: 409 };

	let catalog: SuonasiCatalog;
	try {
		catalog = await fetchSuonasiCatalog();
	} catch (err) {
		return mapCommunityApiErr(err);
	}
	const chartIds = new Set(
		catalog.charts.filter((c) => (c.difficulty ?? 0) > 0).map((c) => c.id),
	);

	const host = await getDataHost();
	const [prevManualRaw, snapRaw] = await Promise.all([
		host.store.get(communityManualKey(userId)),
		host.store.get(communitySnapshotKey(userId)),
	]);
	const prevManual = parseJson<CommunityManualStore>(prevManualRaw);
	const snap = parseJson<CommunitySnapshot>(snapRaw);
	const snapshot = snap?.user?.id === bind.phiraId ? snap : null;

	const nowIso = new Date().toISOString();
	const nextScores: Record<string, CommunityManualScore | null> =
		prevManual && prevManual.phiraId === bind.phiraId
			? { ...prevManual.scores }
			: {};

	const touched: string[] = [];
	for (const [chartId, val] of Object.entries(rawScores)) {
		if (!chartIds.has(chartId)) {
			return {
				error: "invalid_input",
				status: 400,
				detail: `Unknown chart: ${chartId}`,
			};
		}
		if (val === null) {
			delete nextScores[chartId];
			continue;
		}
		touched.push(chartId);
		const norm = normalizeManualScore(val);
		if ("error" in norm) {
			return {
				error: "invalid_input",
				status: 400,
				detail: `${chartId}: ${norm.error}`,
			};
		}
		nextScores[chartId] = {
			score: norm.score,
			accuracy: norm.accuracy,
			updatedAt: nowIso,
		};
	}

	const pruned = pruneCommunityScores(catalog, snapshot, nextScores);
	const removed = new Set(pruned.removed);
	const dropped = touched.filter((id) => removed.has(id)).length;
	const nextStore: CommunityManualStore = {
		phiraId: bind.phiraId,
		scores: pruned.scores,
		updatedAt: nowIso,
	};
	await host.store.set(communityManualKey(userId), JSON.stringify(nextStore));
	runInBackground(dropUserPhiraCommunityCards(userId));

	const enteredCount = Object.values(pruned.scores).filter(
		(v) => v != null,
	).length;

	let rks: number | null = null;
	if (snapshot) {
		const entries = resolveCommunityEntries(catalog, snapshot, nextStore);
		rks = computeCommunityPool(entries).rks;
	}

	return { ok: true, rks, enteredCount, dropped, updatedAt: nowIso };
}

export async function refreshPhiraCommunity(userId: string): Promise<
	| {
			ok: true;
			lastSynced?: string;
			epoch: string;
			cooldownMs: number;
			summary: RefreshSummary | null;
	  }
	| PhiraCommunityErr
> {
	return withDiscordUid(userId, () => refreshPhiraCommunityFor(userId));
}

async function refreshPhiraCommunityFor(userId: string): Promise<
	| {
			ok: true;
			lastSynced?: string;
			epoch: string;
			cooldownMs: number;
			summary: RefreshSummary | null;
	  }
	| PhiraCommunityErr
> {
	const host = await getDataHost();
	const bind = await getPhiraBind(userId);
	if (!bind) return { error: "not_bound", status: 409 };
	const coolKey = communityRefreshKey(userId);
	const claimed = await claimCooldown(host.store, coolKey, REFRESH_COOLDOWN_MS);
	if (!claimed.ok) {
		return {
			error: "refresh_cooldown",
			status: 429,
			retryAfter: retryAfterSec(claimed.remainMs),
		};
	}
	try {
		const [epoch, synced] = await Promise.all([
			getCommunityCardEpoch(host.store, userId),
			syncPhiraCommunityFor(userId, { forceCatalog: true }),
		]);
		if ("error" in synced) {
			await host.store.del(coolKey).catch(() => 0);
			return synced;
		}
		return {
			ok: true,
			lastSynced: synced.snapshot.syncedAt,
			epoch: signCommunityCardEpoch(userId, epoch),
			cooldownMs: claimed.remainMs,
			summary: synced.summary,
		};
	} catch (err) {
		await host.store.del(coolKey).catch(() => 0);
		return mapCommunityApiErr(err);
	}
}

export async function bypassPhiraCommunityCardCache(
	userId: string,
): Promise<
	{ ok: true; epoch: string; cooldownMs: number } | PhiraCommunityErr
> {
	return withDiscordUid(userId, () => bypassPhiraCommunityCardCacheFor(userId));
}

async function bypassPhiraCommunityCardCacheFor(
	userId: string,
): Promise<
	{ ok: true; epoch: string; cooldownMs: number } | PhiraCommunityErr
> {
	const host = await getDataHost();
	const bind = await getPhiraBind(userId);
	if (!bind) return { error: "not_bound", status: 409 };
	const coolKey = communityCardBustKey(userId);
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
	await host.store.set(communityCardEpochKey(userId), epoch);
	runInBackground(dropUserPhiraCommunityCards(userId));
	return {
		ok: true,
		epoch: signCommunityCardEpoch(userId, epoch),
		cooldownMs: claimed.remainMs,
	};
}

export async function communityRefreshCooldownRemaining(
	userId: string,
): Promise<number> {
	const host = await getDataHost();
	return cooldownRemaining(host.store, communityRefreshKey(userId));
}
