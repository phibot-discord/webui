import {
	createCipheriv,
	createDecipheriv,
	createHash,
	randomBytes,
} from "node:crypto";
import {
	type CloudRow,
	type CloudSave,
	CloudSessionError,
	CloudWriteError,
	downloadSaveZip,
	latestRow,
	readCloudSave,
	type SaveUpload,
	uploadCloudSave,
	verifyCloudSave,
} from "@/phi/lib/cloud-save";
import { cloudSyncReady, isCloudSyncToken } from "@/phi/lib/cloud-sync";
import { kvKey } from "@/phi/lib/const";
import { Summary } from "@/phi/lib/phigros";
import {
	asSessionToken,
	blobRegion,
	getToken,
	readSaveRaw,
} from "@/phi/lib/saves";
import { isTapApiFailure, isTapRateLimited } from "@/phi/lib/tapapi";
import { noteTokenUser } from "./account-link";
import { isTapUserId } from "./auth-tickets";
import {
	asServer,
	type BindErr,
	type BindOk,
	type BindServer,
	clearQrAt,
	failBind,
	peekQrAt,
	type QrResume,
	type QrShown,
	type QrWait,
	requestQr,
	sanitizeErrorDetail,
	switchBind,
} from "./bind";
import { playerFromSave } from "./bound";
import { type DataHost, getDataHost } from "./data-host";
import { logger, withDiscordUid } from "./logger";
import { cloudSyncAccount, cloudSyncSession } from "./save-relay";
import { ensureSongInfo } from "./song-info";

export type Slot = "from" | "to";
export type Server = BindServer | "phibot";

export function asSlot(raw: unknown): Slot | undefined {
	return raw === "from" || raw === "to" ? raw : undefined;
}

const QR_KEY = (userId: string, slot: Slot) =>
	kvKey("webMigrateQr", userId, slot);
const QR_LOCK = (userId: string, slot: Slot) =>
	kvKey("webMigrateQrLock", userId, slot);
const STATE_KEY = (userId: string) => kvKey("webMigrate", userId);
const RUN_LOCK = (userId: string) => kvKey("webMigrateLock", userId);
const DONE_KEY = (userId: string) => kvKey("webMigrateDone", userId);
const UNDO_KEY = (userId: string, server: Server, account: string) =>
	kvKey("webMigrateUndo", userId, server, account);
const SAVE_LEFT_KEY = (userId: string) => kvKey("webSaveLeft", userId);
const STATE_TTL_MS = 15 * 60_000;
const LOCK_MS = 3 * 60_000;
const UNDO_TTL_MS = 30 * 24 * 60 * 60_000;
const NO_ROW = "none";
const ENC_PREFIX = "enc:v1:";

const migrateQueues = new Map<string, Promise<unknown>>();

function serializeMigrate<T>(userId: string, fn: () => Promise<T>): Promise<T> {
	const prev = migrateQueues.get(userId) ?? Promise.resolve();
	const run = prev.catch(() => undefined).then(fn);
	const tracked = run.finally(() => {
		if (migrateQueues.get(userId) === tracked) migrateQueues.delete(userId);
	});
	migrateQueues.set(userId, tracked);
	return run;
}

function migrateCipherKey(): Buffer | undefined {
	const secret = process.env.AUTH_SECRET?.trim();
	if (!secret) return undefined;
	return createHash("sha256").update(`phi-migrate-v1:${secret}`).digest();
}

function sealMigratePayload(json: string): string {
	const key = migrateCipherKey();
	if (!key) return json;
	const iv = randomBytes(12);
	const cipher = createCipheriv("aes-256-gcm", key, iv);
	const ct = Buffer.concat([cipher.update(json, "utf8"), cipher.final()]);
	const tag = cipher.getAuthTag();
	return `${ENC_PREFIX}${Buffer.concat([iv, tag, ct]).toString("base64url")}`;
}

function openMigratePayload(raw: string): string | undefined {
	if (!raw.startsWith(ENC_PREFIX)) return raw;
	const key = migrateCipherKey();
	if (!key) return undefined;
	try {
		const buf = Buffer.from(raw.slice(ENC_PREFIX.length), "base64url");
		if (buf.length < 28) return undefined;
		const iv = buf.subarray(0, 12);
		const tag = buf.subarray(12, 28);
		const ct = buf.subarray(28);
		const decipher = createDecipheriv("aes-256-gcm", key, iv);
		decipher.setAuthTag(tag);
		return Buffer.concat([decipher.update(ct), decipher.final()]).toString(
			"utf8",
		);
	} catch {
		return undefined;
	}
}

export type MigrateErr = {
	error:
		| "not_bound"
		| "invalid_token"
		| "qr_expired"
		| "qr_busy"
		| "tapapi_unavailable"
		| "tapapi_rate_limited"
		| "migrate_rejected"
		| "migrate_no_source_save"
		| "migrate_same_account"
		| "migrate_expired"
		| "migrate_busy"
		| "migrate_changed"
		| "migrate_failed"
		| "migrate_unverified"
		| "migrate_bind_expired"
		| "banned";
	status: number;
	detail?: string;
};

export type SaveSide = {
	server: Server;
	player: string;
	hasSave: boolean;
	rks?: number;
	challengeModeRank?: number;
	gameVersion?: number;
	modifiedAt?: string;
};

export type MigratePreview = {
	from: SaveSide;
	to: SaveSide;
	newer: boolean;
	toIsBound: boolean;
};

type Account = { token: string; global: boolean };
type State = {
	from?: Account;
	to?: Account;
	revs?: { from: string; to: string };
};

export type BoundAccount = {
	server?: Server;
	player?: string;
	rks?: number;
};

export async function boundAccount(
	userId: string,
): Promise<BoundAccount | undefined> {
	const host = await getDataHost();
	const token = await getToken(host.rt, userId);
	if (!token) return;
	const raw = await readSaveRaw(host.db, token);
	const region = blobRegion(raw);
	const out: BoundAccount = {
		server: isCloudSyncToken(token)
			? "phibot"
			: region == null
				? undefined
				: region
					? "gb"
					: "cn",
	};
	try {
		const blob = JSON.parse(raw ?? "{}") as {
			saveInfo?: {
				PlayerId?: unknown;
				summary?: { rankingScore?: unknown };
			};
		};
		const player = blob.saveInfo?.PlayerId;
		const rks = blob.saveInfo?.summary?.rankingScore;
		if (typeof player === "string" && player) out.player = player;
		if (typeof rks === "number" && Number.isFinite(rks)) out.rks = rks;
	} catch {}
	return out;
}

function logDetail(what: string, err: unknown): string | undefined {
	const msg = err instanceof Error ? err.message : String(err);
	logger.error(what, err instanceof Error ? err : msg);
	return sanitizeErrorDetail(msg);
}

function failMigrate(err: unknown): MigrateErr {
	const detail = logDetail("migrate failed", err);
	if (isTapRateLimited(err))
		return { error: "tapapi_rate_limited", status: 502 };
	if (isTapApiFailure(err)) return { error: "tapapi_unavailable", status: 502 };
	return { error: "migrate_failed", status: 502, detail };
}

function unverified(err: unknown): MigrateErr {
	const detail = logDetail("migrate unverified", err);
	return { error: "migrate_unverified", status: 502, detail };
}

function rowRev(row: CloudRow | undefined): string {
	if (!row) return NO_ROW;
	return `${row.objectId}:${row.gameFile?.objectId ?? ""}:${row.modifiedAt?.iso ?? row.updatedAt ?? ""}`;
}

function serverOf(account: Account): Server {
	if (isCloudSyncToken(account.token)) return "phibot";
	return account.global ? "gb" : "cn";
}

function summaryOf(raw: string): Summary | undefined {
	try {
		return new Summary(raw);
	} catch {
		return undefined;
	}
}

type Read = { account: Account; save: CloudSave; row?: CloudRow };
type SourceRead = Read & { row: CloudRow };
type Pair = { from: SourceRead; to: Read };

function hasSource(read: Read): read is SourceRead {
	return Boolean(read.row?.gameFile?.url);
}

function side({ account, save, row }: Read): SaveSide {
	const base: SaveSide = {
		server: serverOf(account),
		player: save.nickname || "",
		hasSave: Boolean(row),
	};
	if (!row) return base;
	const summary = summaryOf(row.summary);
	const rks = summary?.rankingScore;
	return {
		...base,
		rks: typeof rks === "number" && Number.isFinite(rks) ? rks : undefined,
		challengeModeRank: summary?.challengeModeRank,
		gameVersion: summary?.gameVersion,
		modifiedAt: row.modifiedAt?.iso ?? row.updatedAt,
	};
}

async function readAccount(account: Account): Promise<Read | MigrateErr> {
	try {
		const save = await readCloudSave(account.token, account.global);
		return { account, save, row: latestRow(save.rows) };
	} catch (err) {
		if (err instanceof CloudSessionError)
			return { error: "migrate_rejected", status: 400 };
		return failMigrate(err);
	}
}

async function readPair(
	from: Account,
	to: Account,
): Promise<Pair | MigrateErr> {
	const [a, b] = await Promise.all([readAccount(from), readAccount(to)]);
	if ("error" in a) return a;
	if ("error" in b) return b;
	if (!hasSource(a)) return { error: "migrate_no_source_save", status: 409 };
	if (serverOf(from) === serverOf(to) && a.save.userId === b.save.userId)
		return { error: "migrate_same_account", status: 409 };
	return { from: a, to: b };
}

function revsOf(pair: Pair) {
	return { from: rowRev(pair.from.row), to: rowRev(pair.to.row) };
}

function preview(pair: Pair, bound: string | undefined): MigratePreview {
	const from = side(pair.from);
	const to = side(pair.to);
	return {
		from,
		to,
		newer: to.hasSave && (from.gameVersion ?? 0) > (to.gameVersion ?? 0),
		toIsBound: bound === pair.to.account.token,
	};
}

async function readState(host: DataHost, userId: string): Promise<State> {
	const raw = await host.db.get(STATE_KEY(userId));
	if (!raw) return {};
	const json = openMigratePayload(raw);
	if (!json) return {};
	try {
		const state = JSON.parse(json) as State;
		return state && typeof state === "object" ? state : {};
	} catch {
		return {};
	}
}

function writeState(host: DataHost, userId: string, state: State) {
	return host.db.set(
		STATE_KEY(userId),
		sealMigratePayload(JSON.stringify(state)),
		STATE_TTL_MS,
	);
}

async function readDone(
	host: DataHost,
	userId: string,
): Promise<Account | undefined> {
	const raw = await host.db.get(DONE_KEY(userId));
	if (!raw) return undefined;
	const json = openMigratePayload(raw);
	if (!json) return undefined;
	try {
		const done = JSON.parse(json) as Partial<Account> | null;
		const token = asSessionToken(done?.token);
		return token ? { token, global: done?.global === true } : undefined;
	} catch {
		return undefined;
	}
}

export type SlotReady = {
	status: "ready";
	side: SaveSide;
	preview?: MigratePreview;
};

function connectSlot(
	host: DataHost,
	userId: string,
	slot: Slot,
	account: Account,
): Promise<SlotReady | MigrateErr> {
	return serializeMigrate(userId, () =>
		connectSlotLocked(host, userId, slot, account),
	);
}

async function connectSlotLocked(
	host: DataHost,
	userId: string,
	slot: Slot,
	account: Account,
): Promise<SlotReady | MigrateErr> {
	if (await host.rt.store.isSessionTokenBanned(account.token))
		return { error: "banned", status: 403 };
	if (slot === "from") {
		const read = await readAccount(account);
		if ("error" in read) return read;
		if (!hasSource(read))
			return { error: "migrate_no_source_save", status: 409 };
		await Promise.all([
			writeState(host, userId, { from: account }),
			host.db.del(DONE_KEY(userId)).catch(() => undefined),
		]);
		return { status: "ready", side: side(read) };
	}
	const state = await readState(host, userId);
	if (!state.from) return { error: "migrate_expired", status: 410 };
	const pair = await readPair(state.from, account);
	if ("error" in pair) return pair;
	const [bound] = await Promise.all([
		getToken(host.rt, userId),
		writeState(host, userId, {
			from: state.from,
			to: account,
			revs: revsOf(pair),
		}),
	]);
	const view = preview(pair, bound);
	return { status: "ready", side: view.to, preview: view };
}

export async function boundAsFrom(
	userId: string,
): Promise<SlotReady | MigrateErr> {
	return withDiscordUid(userId, async () => {
		const host = await getDataHost();
		const token = await getToken(host.rt, userId);
		if (!token) return { error: "not_bound", status: 409 };
		const region = blobRegion(await readSaveRaw(host.db, token));
		const connect = (global: boolean) =>
			connectSlot(host, userId, "from", { token, global });
		try {
			if (region != null) return await connect(region);
			const cn = await connect(false);
			return "error" in cn && cn.error === "migrate_rejected"
				? await connect(true)
				: cn;
		} catch (err) {
			return failMigrate(err);
		}
	});
}

export async function startMigrateQr(
	userId: string,
	slot: Slot,
	server: unknown,
): Promise<QrShown | MigrateErr> {
	return withDiscordUid(userId, async () => {
		const host = await getDataHost();
		try {
			const [{ stored, ...shown }] = await Promise.all([
				requestQr(host.rt, asServer(server) === "gb"),
				clearMigrateQr(userId, slot),
			]);
			await host.db.set(
				QR_KEY(userId, slot),
				JSON.stringify(stored),
				shown.expiresIn * 1000,
			);
			return shown;
		} catch (err) {
			return failMigrate(err);
		}
	});
}

export function peekMigrateQr(
	userId: string,
	slot: Slot,
): Promise<QrWait | MigrateErr | QrResume> {
	return peekQrAt(QR_KEY(userId, slot), QR_LOCK(userId, slot));
}

export async function finishMigrateQr(
	userId: string,
	slot: Slot,
	resume: QrResume["resume"],
): Promise<SlotReady | MigrateErr> {
	return withDiscordUid(userId, async () => {
		const host = await getDataHost();
		const locked = await host.store.set(QR_LOCK(userId, slot), "1", {
			nx: true,
			ttlMs: LOCK_MS,
		});
		if (locked !== "OK") return { error: "qr_busy", status: 409 };
		try {
			let token: string | undefined;
			try {
				token = asSessionToken(
					String(
						(await host.rt.getQRcode.getSessionToken(
							resume.result,
							resume.useGlobal,
						)) || "",
					),
				);
			} catch (err) {
				return failMigrate(err);
			}
			if (!token) return { error: "invalid_token", status: 400 };
			return await connectSlot(host, userId, slot, {
				token,
				global: resume.useGlobal,
			}).catch(failMigrate);
		} finally {
			await clearMigrateQr(userId, slot);
		}
	});
}

export async function connectMigrateToken(
	userId: string,
	slot: Slot,
	rawToken: unknown,
	server: unknown,
): Promise<SlotReady | MigrateErr> {
	return withDiscordUid(userId, async () => {
		const token = asSessionToken(rawToken);
		if (!token) return { error: "invalid_token", status: 400 };
		const host = await getDataHost();
		try {
			const [, ready] = await Promise.all([
				host.db.del(QR_KEY(userId, slot)).catch(() => undefined),
				connectSlot(host, userId, slot, {
					token,
					global: asServer(server) === "gb",
				}),
			]);
			return ready;
		} catch (err) {
			return failMigrate(err);
		}
	});
}

export async function connectPhibot(
	userId: string,
	slot: Slot,
	name?: string,
): Promise<SlotReady | MigrateErr> {
	return withDiscordUid(userId, async () => {
		if (!cloudSyncReady() || isTapUserId(userId))
			return { error: "migrate_rejected", status: 400 };
		const host = await getDataHost();
		if (slot === "to") {
			const state = await readState(host, userId);
			if (!state.from) return { error: "migrate_expired", status: 410 };
		}
		const found =
			slot === "from"
				? await cloudSyncSession(userId)
				: await cloudSyncAccount(userId, name);
		if ("error" in found)
			return found.error === "no_save"
				? { error: "migrate_no_source_save", status: 409 }
				: { error: "migrate_failed", status: 502, detail: found.error };
		try {
			const [, ready] = await Promise.all([
				host.db.del(QR_KEY(userId, slot)).catch(() => undefined),
				connectSlot(host, userId, slot, { token: found.token, global: false }),
			]);
			return ready;
		} catch (err) {
			return failMigrate(err);
		}
	});
}

export type MigrateDone = {
	status: "done";
	to: SaveSide;
	toIsBound: boolean;
	bindOffer?: "ask" | "tap";
};

export async function runMigrate(
	userId: string,
): Promise<MigrateDone | (MigrateErr & { preview?: MigratePreview })> {
	return withDiscordUid(userId, async () => {
		const host = await getDataHost();
		const locked = await host.store.set(RUN_LOCK(userId), "1", {
			nx: true,
			ttlMs: LOCK_MS,
		});
		if (locked !== "OK") return { error: "migrate_busy", status: 409 };
		try {
			return await runMigrateFor(host, userId);
		} catch (err) {
			return failMigrate(err);
		} finally {
			await host.store.del(RUN_LOCK(userId)).catch(() => 0);
		}
	});
}

async function runMigrateFor(
	host: DataHost,
	userId: string,
): Promise<MigrateDone | (MigrateErr & { preview?: MigratePreview })> {
	const state = await readState(host, userId);
	if (!state.from || !state.to || !state.revs)
		return { error: "migrate_expired", status: 410 };
	const bans = await Promise.all([
		host.rt.store.isSessionTokenBanned(state.from.token),
		host.rt.store.isSessionTokenBanned(state.to.token),
	]);
	if (bans.some(Boolean)) return { error: "banned", status: 403 };
	const pair = await readPair(state.from, state.to);
	if ("error" in pair) return pair;
	const { from, to } = pair;
	const revs = revsOf(pair);
	if (revs.from !== state.revs.from || revs.to !== state.revs.to) {
		const [bound] = await Promise.all([
			getToken(host.rt, userId),
			writeState(host, userId, { ...state, revs }),
		]);
		return {
			error: "migrate_changed",
			status: 409,
			preview: preview(pair, bound),
		};
	}
	const zip = await downloadSaveZip(
		from.row.gameFile?.url ?? "",
		from.account.global,
	);
	const toServer = serverOf(to.account);
	const undoKey = UNDO_KEY(userId, toServer, to.save.userId);
	const undoWritten = await host.store.set(
		undoKey,
		JSON.stringify({
			at: new Date().toISOString(),
			server: toServer,
			user: to.save.userId,
			row: to.row?.objectId ?? null,
			gameFile: to.row?.gameFile?.objectId,
			url: to.row?.gameFile?.url,
			summary: to.row?.summary,
			modifiedAt: to.row?.modifiedAt?.iso,
		}),
		{ nx: true, ttlMs: UNDO_TTL_MS },
	);
	const upload: SaveUpload = {
		userId: to.save.userId,
		rowId: to.row?.objectId,
		name: from.row.name,
		zip,
		summary: from.row.summary,
	};
	const { token, global } = to.account;
	let written: { fileId: string; rowId: string };
	try {
		written = await uploadCloudSave(token, global, upload);
	} catch (err) {
		if (err instanceof CloudWriteError) return unverified(err);
		if (undoWritten === "OK") await host.store.del(undoKey).catch(() => 0);
		throw err;
	}
	logger.info(
		`migrate ${serverOf(from.account)}→${toServer} ${upload.rowId ? "updated" : "created"} ${written.rowId} file ${written.fileId} (${zip.length} bytes)`,
	);
	let row: CloudRow;
	try {
		row = await verifyCloudSave(token, global, written, upload);
	} catch (err) {
		return unverified(err);
	}
	const [bound] = await Promise.all([
		getToken(host.rt, userId),
		host.db.del(STATE_KEY(userId)).catch(() => undefined),
	]);
	const toIsBound = bound === token;
	return {
		status: "done",
		to: side({ ...to, row }),
		toIsBound,
		bindOffer: toIsBound
			? undefined
			: await offerBind(host, userId, to.account),
	};
}

async function offerBind(
	host: DataHost,
	userId: string,
	account: Account,
): Promise<MigrateDone["bindOffer"]> {
	if (isTapUserId(userId)) return "tap";
	try {
		await host.db.set(
			DONE_KEY(userId),
			sealMigratePayload(JSON.stringify(account)),
			STATE_TTL_MS,
		);
		return "ask";
	} catch (err) {
		logDetail("migrate bind offer not saved", err);
		return undefined;
	}
}

export async function bindMigrated(
	userId: string,
): Promise<BindOk | BindErr | MigrateErr> {
	return withDiscordUid(userId, async () => {
		const host = await getDataHost();
		const locked = await host.store.set(RUN_LOCK(userId), "1", {
			nx: true,
			ttlMs: LOCK_MS,
		});
		if (locked !== "OK") return { error: "migrate_busy", status: 409 };
		try {
			return await bindMigratedFor(host, userId);
		} finally {
			await host.store.del(RUN_LOCK(userId)).catch(() => 0);
		}
	});
}

async function bindMigratedFor(
	host: DataHost,
	userId: string,
): Promise<BindOk | BindErr | MigrateErr> {
	let to: Account | undefined;
	let save: Awaited<ReturnType<typeof switchBind>>;
	try {
		to = await readDone(host, userId);
		if (!to) return { error: "migrate_bind_expired", status: 410 };
		await ensureSongInfo();
		save = await switchBind(host, userId, to.token, to.global, {
			carryHistory: true,
		});
	} catch (err) {
		return failBind(err);
	}
	await Promise.all([
		noteTokenUser(userId, to.token),
		host.db.del(DONE_KEY(userId)).catch(() => undefined),
		isCloudSyncToken(to.token)
			? host.db.del(SAVE_LEFT_KEY(userId)).catch(() => undefined)
			: Promise.resolve(),
	]);
	return playerFromSave(save);
}

export function clearMigrateQr(userId: string, slot: Slot) {
	return clearQrAt(QR_KEY(userId, slot), QR_LOCK(userId, slot));
}

export async function resetMigrate(userId: string) {
	return serializeMigrate(userId, async () => {
		const host = await getDataHost();
		await Promise.all([
			clearMigrateQr(userId, "from"),
			clearMigrateQr(userId, "to"),
			host.db.del(STATE_KEY(userId)).catch(() => undefined),
			host.db.del(DONE_KEY(userId)).catch(() => undefined),
		]);
	});
}
