import QRCode from "qrcode";
import { type BackupDiff, diffBackupRecords } from "@/lib/backup-diff";
import {
	cloudSyncFetch,
	cloudSyncReady,
	isCloudSyncToken,
} from "@/phi/lib/cloud-sync";
import { getInfo } from "@/phi/lib/get-info";
import { readSaveRecordsFromZip, Summary } from "@/phi/lib/phigros";
import { clearUser, getToken } from "@/phi/lib/saves";
import { isTapUserId } from "./auth-tickets";
import { bindCloudSync, leftCloudSync } from "./bind";
import { getDataHost } from "./data-host";
import { logger } from "./logger";
import { loadManual } from "./manual";
import { ensureSongInfo } from "./song-info";

export type RelayDevice = {
	id: string;
	device: string;
	port: number;
	assignedAt: string;
	expiresAt: string;
	renewedAt: string | null;
	lastUsedAt: string | null;
	config: string;
	qr: string;
};

export type SaveSummary = {
	rks: number | null;
	challengeModeRank: number | null;
	gameVersion: number | null;
	cleared: number | null;
	fullCombo: number | null;
	phi: number | null;
};

export type SaveFile = {
	id: string;
	size: number | null;
	createdAt: string;
	modifiedAt: string | null;
	summary: SaveSummary | null;
};

export type BackupFile = SaveFile & {
	pinned: boolean;
	replacedAt: string | null;
};

export type Backups = {
	keep: number;
	maxKeep: number;
	current: SaveFile | null;
	backups: BackupFile[];
};

type RawFile = Omit<SaveFile, "summary"> & {
	summary: string | null;
	pinned?: boolean;
	replacedAt?: string | null;
};

type RawBackups = {
	keep: number;
	maxKeep: number;
	current: RawFile | null;
	backups: RawFile[];
};

type Lent = Omit<RelayDevice, "qr">;

type Listing = Omit<RelayDevices, "devices" | "backups"> & {
	devices: Lent[];
	backups?: Backups | null;
};

export type RelayDevices = {
	devices: RelayDevice[];
	max: number;
	now: string;
	leaseMinutes: number;
	renewMinutes: number;
	backups?: Backups | null;
};

export type RelayErrCode =
	| "relay_unavailable"
	| "no_relay"
	| "relay_full"
	| "device_limit"
	| "not_yet"
	| "name_taken"
	| "no_tunnel";

export type RelayErr = {
	error: RelayErrCode;
	status: number;
	retryMinutes?: number;
	renewAt?: string;
};

const SAID: readonly RelayErrCode[] = [
	"no_relay",
	"relay_full",
	"device_limit",
	"not_yet",
	"name_taken",
	"no_tunnel",
];

const LEASE_MINUTES = 30 * 24 * 60;
const RENEW_MINUTES = 5 * 24 * 60;

function sumCounts(values: readonly number[]): number | null {
	if (values.length !== 4) return null;
	let sum = 0;
	for (const v of values) {
		if (!Number.isFinite(v) || v < 0) return null;
		sum += v;
	}
	return sum;
}

function summaryOf(raw: string | null): SaveSummary | null {
	if (!raw) return null;
	try {
		const s = new Summary(raw);
		return {
			rks: Number.isFinite(s.rankingScore) ? s.rankingScore : null,
			challengeModeRank: s.challengeModeRank || null,
			gameVersion:
				Number.isInteger(s.gameVersion) && s.gameVersion > 0
					? s.gameVersion
					: null,
			cleared: sumCounts(s.cleared),
			fullCombo: sumCounts(s.fullCombo),
			phi: sumCounts(s.phi),
		};
	} catch {
		return null;
	}
}

function fileOf(raw: RawFile): SaveFile {
	return {
		id: raw.id,
		size: raw.size ?? null,
		createdAt: raw.createdAt,
		modifiedAt: raw.modifiedAt ?? null,
		summary: summaryOf(raw.summary),
	};
}

export function backupsOf(raw: unknown): Backups | null {
	const b = raw as RawBackups | null | undefined;
	if (!b || !Array.isArray(b.backups)) return null;
	return {
		keep: b.keep,
		maxKeep: b.maxKeep,
		current: b.current ? fileOf(b.current) : null,
		backups: b.backups.map((f) => ({
			...fileOf(f),
			pinned: f.pinned === true,
			replacedAt: f.replacedAt ?? null,
		})),
	};
}

async function withQr(device: Lent): Promise<RelayDevice> {
	const png = await QRCode.toBuffer(device.config, { scale: 6, margin: 4 });
	return { ...device, qr: `data:image/png;base64,${png.toString("base64")}` };
}

async function readListing(res: Response): Promise<Listing | RelayErr> {
	const body = (await res.json().catch(() => ({}))) as {
		devices?: Lent[];
		max?: number;
		now?: string;
		leaseMinutes?: number;
		renewMinutes?: number;
		retryAt?: string;
		renewAt?: string;
		code?: string;
		backups?: unknown;
	};
	if (!res.ok || !Array.isArray(body.devices)) {
		const code = SAID.find((c) => c === body.code);
		if (!code) logger.warn(`save relay ${res.status} ${body.code ?? "-"}`);
		if (!code) return { error: "relay_unavailable", status: 502 };
		const wait = Date.parse(body.retryAt ?? "") - Date.parse(body.now ?? "");
		if (code === "relay_full" && wait > 0)
			return {
				error: code,
				status: res.status,
				retryMinutes: Math.ceil(wait / 60_000),
			};
		if (code === "not_yet" && body.renewAt)
			return { error: code, status: res.status, renewAt: body.renewAt };
		return { error: code, status: res.status };
	}
	return {
		devices: body.devices.map((d) => ({
			...d,
			port: d.port ?? 0,
			renewedAt: d.renewedAt ?? null,
			lastUsedAt: d.lastUsedAt ?? null,
		})),
		max: body.max ?? body.devices.length,
		now: body.now ?? new Date().toISOString(),
		leaseMinutes: body.leaseMinutes ?? LEASE_MINUTES,
		renewMinutes: body.renewMinutes ?? RENEW_MINUTES,
		...("backups" in body ? { backups: backupsOf(body.backups) } : {}),
	};
}

async function read(res: Response): Promise<RelayDevices | RelayErr> {
	const listing = await readListing(res);
	if ("error" in listing) return listing;
	return {
		...listing,
		devices: await Promise.all(listing.devices.map(withQr)),
	};
}

async function ask<T, E>(
	send: () => Promise<Response>,
	parse: (res: Response) => Promise<T | E>,
	fallback: E,
): Promise<T | E> {
	try {
		return await parse(await send());
	} catch (err) {
		logger.warn(
			`save relay unreachable: ${err instanceof Error ? err.message : err}`,
		);
		return fallback;
	}
}

const UNAVAILABLE: RelayErr = { error: "relay_unavailable", status: 502 };

function fetchDevices(discordId: string, withBackups: boolean) {
	return cloudSyncFetch(
		`/relay/devices?discordId=${encodeURIComponent(discordId)}${withBackups ? "&backups=1" : ""}`,
	);
}

export function relayDevices(discordId: string) {
	return ask(() => fetchDevices(discordId, true), read, UNAVAILABLE);
}

export function relayTunnels(discordId: string) {
	return ask(() => fetchDevices(discordId, false), readListing, UNAVAILABLE);
}

export function addRelayDevice(discordId: string, device: string) {
	return ask(
		() =>
			cloudSyncFetch("/relay/devices", {
				method: "POST",
				body: { discordId, device },
			}),
		read,
		UNAVAILABLE,
	);
}

export type TunnelChange = "renew" | "rename" | "revoke";

export function changeRelayDevice(
	discordId: string,
	change: TunnelChange,
	id: string,
	device?: string,
) {
	return ask(
		() =>
			cloudSyncFetch(`/relay/devices/${change}`, {
				method: "POST",
				body: { discordId, id, device },
			}),
		read,
		UNAVAILABLE,
	);
}

export type BackupAction = "restore" | "pin" | "unpin" | "delete" | "keep";

export type BackupErrCode =
	| "current"
	| "no_file"
	| "pin_limit"
	| "unpin_first"
	| "no_summary"
	| "no_save"
	| "no_account"
	| "relay_unavailable";

export type BackupErr = { error: BackupErrCode; status: number };

const BACKUP_SAID: readonly BackupErrCode[] = [
	"current",
	"no_file",
	"pin_limit",
	"unpin_first",
	"no_summary",
	"no_save",
	"no_account",
];

export async function changeBackups(
	discordId: string,
	action: BackupAction,
	target: { id?: string; keep?: number },
): Promise<{ backups: Backups; changed: boolean } | BackupErr> {
	return ask(
		() =>
			cloudSyncFetch("/bind/backups", {
				method: "POST",
				body: { discordId, action, ...target },
			}),
		async (res) => {
			const body = (await res.json().catch(() => ({}))) as {
				code?: string;
				changed?: boolean;
				backups?: unknown;
			};
			const backups = backupsOf(body.backups);
			if (res.ok && backups) return { backups, changed: body.changed === true };
			const code = BACKUP_SAID.find((c) => c === body.code);
			if (!code) logger.warn(`save backups ${res.status} ${body.code ?? "-"}`);
			return code
				? { error: code, status: res.status === 404 ? 404 : 409 }
				: { error: "relay_unavailable" as const, status: 502 };
		},
		{ error: "relay_unavailable", status: 502 },
	);
}

const BACKUP_FILE_MAX_BYTES = 8 * 1024 * 1024;

async function readArrayBufferCapped(
	res: Response,
	maxBytes: number,
): Promise<ArrayBuffer | null> {
	const contentLength = Number(res.headers.get("content-length") ?? "");
	if (Number.isFinite(contentLength) && contentLength > maxBytes) {
		await res.body?.cancel().catch(() => undefined);
		return null;
	}
	if (!res.body) {
		const buf = await res.arrayBuffer();
		return buf.byteLength > maxBytes ? null : buf;
	}
	const reader = res.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel().catch(() => undefined);
				return null;
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}
	const out = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		out.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return out.buffer;
}

export async function backupFile(
	discordId: string,
	id: string,
): Promise<{ bytes: ArrayBuffer; at: string | null } | BackupErr> {
	try {
		const res = await cloudSyncFetch(
			`/bind/backups/file?discordId=${encodeURIComponent(discordId)}&id=${encodeURIComponent(id)}`,
		);
		if (res.status === 404 || res.status === 400)
			return { error: "no_file", status: 404 };
		if (!res.ok) {
			logger.warn(`save backup file ${res.status}`);
			return { error: "relay_unavailable", status: 502 };
		}
		const bytes = await readArrayBufferCapped(res, BACKUP_FILE_MAX_BYTES);
		if (!bytes) {
			logger.warn("save backup file exceeded size cap");
			return { error: "relay_unavailable", status: 502 };
		}
		return {
			bytes,
			at: res.headers.get("last-modified"),
		};
	} catch (err) {
		logger.warn(
			`save backup file unreachable: ${err instanceof Error ? err.message : err}`,
		);
		return { error: "relay_unavailable", status: 502 };
	}
}

export async function diffBackup(
	discordId: string,
	id: string,
): Promise<{ diff: BackupDiff } | BackupErr> {
	const listing = await ask(
		() => fetchDevices(discordId, true),
		readListing,
		UNAVAILABLE,
	);
	if ("error" in listing) return { error: "relay_unavailable", status: 502 };
	const current = listing.backups?.current;
	const target = listing.backups?.backups.find((b) => b.id === id);
	if (!current) return { error: "no_save", status: 404 };
	if (!target) return { error: "no_file", status: 404 };
	const [curFile, bakFile] = await Promise.all([
		backupFile(discordId, current.id),
		backupFile(discordId, target.id),
		ensureSongInfo().catch(() => undefined),
	]);
	if ("error" in curFile) return curFile;
	if ("error" in bakFile) return bakFile;
	try {
		const [curRecords, bakRecords] = await Promise.all([
			readSaveRecordsFromZip(curFile.bytes),
			readSaveRecordsFromZip(bakFile.bytes),
		]);
		const rksDelta =
			current.summary?.rks != null && target.summary?.rks != null
				? Math.round((target.summary.rks - current.summary.rks) * 1e4) / 1e4
				: null;
		const diff = diffBackupRecords(
			curRecords,
			bakRecords,
			(songId, rank) => {
				const raw = getInfo.raw(songId);
				const song =
					raw?.song || getInfo.idgetsong(songId) || songId.replace(/\.0$/, "");
				const constant = Number(raw?.chart?.[rank]?.difficulty) || 0;
				return { song, constant };
			},
			rksDelta,
		);
		return { diff };
	} catch (err) {
		logger.warn(
			`backup diff unreadable: ${err instanceof Error ? err.message : err}`,
		);
		return { error: "no_summary", status: 422 };
	}
}

export async function phibotSaveBound(discordId: string): Promise<boolean> {
	const host = await getDataHost();
	return isCloudSyncToken(await getToken(host.rt, discordId));
}

export async function cloudSyncSession(
	discordId: string,
	timeoutMs?: number,
): Promise<
	{ token: string } | { error: "no_save" | "relay_unavailable"; status: number }
> {
	try {
		const res = await cloudSyncFetch(
			`/bind/session?discordId=${encodeURIComponent(discordId)}`,
			{ timeoutMs },
		);
		const body = (await res.json().catch(() => ({}))) as {
			sessionToken?: unknown;
			code?: string;
		};
		if (res.ok && isCloudSyncToken(body.sessionToken))
			return { token: body.sessionToken };
		if (
			res.status === 404 &&
			(body.code === "no_account" || body.code === "no_save")
		)
			return { error: "no_save", status: 404 };
		logger.warn(`save session ${res.status} ${body.code ?? "-"}`);
	} catch (err) {
		logger.warn(
			`save session unreachable: ${err instanceof Error ? err.message : err}`,
		);
	}
	return { error: "relay_unavailable", status: 502 };
}

export async function claimSaveOnVisit(userId: string): Promise<boolean> {
	if (!cloudSyncReady() || isTapUserId(userId)) return false;
	const host = await getDataHost();
	if (await getToken(host.rt, userId)) return true;
	if (await loadManual(host.db, userId)) return true;
	if (await leftCloudSync(userId)) return false;
	const found = await cloudSyncSession(userId);
	if ("error" in found) return false;
	return !(
		"error" in
		(await bindCloudSync(userId, found.token, { onlyIfUnbound: true }))
	);
}

export async function saveWaiting(userId: string): Promise<boolean> {
	if (!cloudSyncReady() || isTapUserId(userId)) return false;
	if (await leftCloudSync(userId)) return false;
	return !("error" in (await cloudSyncSession(userId, 4_000)));
}

export async function cloudSyncAccount(
	discordId: string,
	name?: string,
): Promise<{ token: string } | { error: "relay_unavailable"; status: number }> {
	try {
		const res = await cloudSyncFetch("/bind/account", {
			method: "POST",
			body: { discordId, name: name || undefined },
		});
		const body = (await res.json().catch(() => ({}))) as {
			sessionToken?: unknown;
			code?: string;
		};
		if (res.ok && isCloudSyncToken(body.sessionToken))
			return { token: body.sessionToken };
		logger.warn(`save account ${res.status} ${body.code ?? "-"}`);
	} catch (err) {
		logger.warn(
			`save account unreachable: ${err instanceof Error ? err.message : err}`,
		);
	}
	return { error: "relay_unavailable", status: 502 };
}

export type RevokeResult =
	| { status: "revoked"; rebound: boolean | null }
	| { error: "no_account" | "relay_unavailable"; status: number };

export async function revokeCloudSync(
	discordId: string,
): Promise<RevokeResult> {
	try {
		const res = await cloudSyncFetch("/bind/revoke", {
			method: "POST",
			body: { discordId },
		});
		const body = (await res.json().catch(() => ({}))) as {
			sessionToken?: unknown;
			code?: string;
		};
		if (res.ok && isCloudSyncToken(body.sessionToken)) {
			const host = await getDataHost();
			if (!isCloudSyncToken(await getToken(host.rt, discordId)))
				return { status: "revoked", rebound: null };
			const bound = await bindCloudSync(discordId, body.sessionToken);
			if (
				"error" in bound &&
				typeof host.rt.store.clearLocalCredentials === "function"
			) {
				await clearUser(host.rt, discordId).catch(() => undefined);
			}
			return { status: "revoked", rebound: !("error" in bound) };
		}
		if (res.status === 404 && body.code === "no_account")
			return { error: "no_account", status: 404 };
		logger.warn(`save revoke ${res.status} ${body.code ?? "-"}`);
	} catch (err) {
		logger.warn(
			`save revoke unreachable: ${err instanceof Error ? err.message : err}`,
		);
	}
	return { error: "relay_unavailable", status: 502 };
}
