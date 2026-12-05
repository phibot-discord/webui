import { createHash } from "node:crypto";
import JSZip from "jszip";
import { logger } from "@/server/logger";
import { cloudSyncUrl } from "./cloud-sync";
import { cloudRegion } from "./phigros";
import { fetchSaveFile } from "./save-host";
import {
	externalSafeAgent,
	QINIU_HOST,
	TAPAPI_SAVE_TIMEOUT_MS,
	tapFetch,
} from "./tapapi";

export const SAVE_ENTRIES = [
	"gameKey",
	"gameProgress",
	"gameRecord",
	"settings",
	"user",
] as const;
const SAVE_MAX_BYTES = 8 * 1024 * 1024;

class CloudSaveError extends Error {
	readonly status?: number;

	constructor(message: string, status?: number) {
		super(message);
		this.name = "CloudSaveError";
		this.status = status;
	}
}

export class CloudSessionError extends CloudSaveError {
	constructor(message: string, status?: number) {
		super(message, status);
		this.name = "CloudSessionError";
	}
}

export class CloudWriteError extends CloudSaveError {
	constructor(message: string) {
		super(message);
		this.name = "CloudWriteError";
	}
}

export type CloudRow = {
	objectId: string;
	name?: string;
	summary: string;
	modifiedAt?: { iso?: string };
	updatedAt?: string;
	gameFile?: { objectId?: string; url?: string };
};

export type CloudSave = {
	userId: string;
	nickname?: string;
	rows: CloudRow[];
};

type FileToken = {
	objectId?: string;
	token?: string;
	key?: string;
	bucket?: string;
	upload_url?: string;
	provider?: string;
	mime_type?: string;
};

function pointer(className: string, objectId: string) {
	return { __type: "Pointer", className, objectId };
}

export function md5Hex(data: Buffer): string {
	return createHash("md5").update(data).digest("hex");
}

async function jsonOrThrow<T>(res: Response, label: string): Promise<T> {
	const body = (await res.json().catch(() => undefined)) as
		| (T & { error?: string })
		| undefined;
	if (!res.ok) {
		const why = typeof body?.error === "string" ? ` ${body.error}` : "";
		throw new CloudSaveError(`${label} ${res.status}${why}`, res.status);
	}
	return (body ?? {}) as T;
}

async function lcCall<T>(
	global: boolean,
	session: string,
	path: string,
	init: { method?: string; body?: unknown } = {},
): Promise<T> {
	const r = cloudRegion(global, session);
	const json = init.body !== undefined;
	const res = await tapFetch(cloudSyncUrl(`${r.baseUrl}${path}`), {
		method: init.method ?? "GET",
		headers: {
			...r.headers,
			"X-LC-Session": session,
			...(json ? { "Content-Type": "application/json" } : {}),
		},
		body: json ? JSON.stringify(init.body) : undefined,
	});
	return jsonOrThrow<T>(res, "Phigros cloud");
}

function rowTime(row: CloudRow): number {
	const t = new Date(row.modifiedAt?.iso ?? row.updatedAt ?? 0).getTime();
	return Number.isFinite(t) ? t : 0;
}

export function latestRow(rows: CloudRow[]): CloudRow | undefined {
	return [...rows].sort((a, b) => rowTime(b) - rowTime(a))[0];
}

export async function readCloudSave(
	session: string,
	global: boolean,
): Promise<CloudSave> {
	const me = await lcCall<{ objectId?: string; nickname?: string }>(
		global,
		session,
		"/users/me",
	).catch((err: unknown) => {
		if (
			err instanceof CloudSaveError &&
			err.status != null &&
			err.status >= 400 &&
			err.status < 500
		)
			throw new CloudSessionError(err.message, err.status);
		throw err;
	});
	if (!me.objectId) throw new CloudSaveError("Phigros cloud returned no user");
	const rows = await readRows(session, global, me.objectId);
	return { userId: me.objectId, nickname: me.nickname, rows };
}

async function readRows(
	session: string,
	global: boolean,
	userId: string,
): Promise<CloudRow[]> {
	const where = encodeURIComponent(
		JSON.stringify({ user: pointer("_User", userId) }),
	);
	const data = await lcCall<{ results?: CloudRow[] }>(
		global,
		session,
		`/gamesaves?skip=0&limit=100&where=${where}&include=gameFile`,
	);
	return (data.results ?? []).filter(
		(row): row is CloudRow =>
			typeof row?.objectId === "string" && typeof row.summary === "string",
	);
}

export async function checkSaveZip(zip: Buffer): Promise<void> {
	if (!zip.length || zip.length > SAVE_MAX_BYTES)
		throw new CloudSaveError(`save is ${zip.length} bytes`);
	let archive: JSZip;
	try {
		archive = await JSZip.loadAsync(zip);
	} catch {
		throw new CloudSaveError("save is not a ZIP");
	}
	const missing = SAVE_ENTRIES.filter((name) => !archive.file(name));
	if (missing.length)
		throw new CloudSaveError(`save is missing ${missing.join(", ")}`);
}

const SAVE_DOWNLOAD_MAX = 8 * 1024 * 1024;

export async function downloadSaveZip(
	url: string,
	global?: boolean,
): Promise<Buffer> {
	const res = await fetchSaveFile(url, global);
	if (!res.ok)
		throw new CloudSaveError(`save download ${res.status}`, res.status);
	if (Number(res.headers.get("content-length")) > SAVE_DOWNLOAD_MAX)
		throw new CloudSaveError("save file is too large");
	let zip: Buffer;
	if (!res.body) {
		const ab = await res.arrayBuffer();
		if (ab.byteLength > SAVE_DOWNLOAD_MAX)
			throw new CloudSaveError("save file is too large");
		zip = Buffer.from(ab);
	} else {
		const reader = res.body.getReader();
		const chunks: Uint8Array[] = [];
		let total = 0;
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			total += value.byteLength;
			if (total > SAVE_DOWNLOAD_MAX) {
				await reader.cancel().catch(() => undefined);
				throw new CloudSaveError("save file is too large");
			}
			chunks.push(value);
		}
		zip = Buffer.concat(chunks, total);
	}
	await checkSaveZip(zip);
	return zip;
}

export function qiniuObjectName(key: string): string {
	return Buffer.from(key, "utf8")
		.toString("base64")
		.replaceAll("+", "-")
		.replaceAll("/", "_");
}

function qiniuOrigin(raw: string): string {
	let url: URL;
	try {
		url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
	} catch {
		throw new CloudSaveError("upload host is not a URL");
	}
	if (url.protocol !== "https:" || url.port || !QINIU_HOST.test(url.hostname))
		throw new CloudSaveError(`upload host ${url.hostname} is not Qiniu`);
	return url.origin;
}

async function qiniuCall<T>(
	url: string,
	init: RequestInit,
	timeoutMs?: number,
): Promise<T> {
	return jsonOrThrow<T>(await tapFetch(url, init, timeoutMs), "Qiniu");
}

async function qiniuPut(
	file: { token: string; key: string; bucket: string; upload_url: string },
	zip: Buffer,
) {
	const object = `${qiniuOrigin(file.upload_url)}/buckets/${encodeURIComponent(file.bucket)}/objects/${qiniuObjectName(file.key)}/uploads`;
	const auth = { Authorization: `UpToken ${file.token}` };
	const init = await qiniuCall<{ uploadId?: string }>(object, {
		method: "POST",
		headers: auth,
	});
	if (!init.uploadId) throw new CloudSaveError("Qiniu returned no uploadId");
	const upload = `${object}/${encodeURIComponent(init.uploadId)}`;
	const part = await qiniuCall<{ etag?: string }>(
		`${upload}/1`,
		{
			method: "PUT",
			headers: { ...auth, "Content-Type": "application/octet-stream" },
			body: new Uint8Array(zip),
		},
		TAPAPI_SAVE_TIMEOUT_MS,
	);
	if (!part.etag) throw new CloudSaveError("Qiniu returned no part etag");
	await qiniuCall(upload, {
		method: "POST",
		headers: { ...auth, "Content-Type": "application/json" },
		body: JSON.stringify({ parts: [{ partNumber: 1, etag: part.etag }] }),
	});
}

const PRIVATE_HOST =
	/^(?:localhost|127\.|10\.|0\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|169\.254\.|192\.168\.|198\.1[89]\.|172\.(?:1[6-9]|2\d|3[01])\.|\[?::1\]?|\[?fe80:|\[?fc|\[?fd)/i;

async function s3Put(raw: string, mime: string | undefined, zip: Buffer) {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		throw new CloudSaveError("upload URL is not a URL");
	}
	if (
		url.protocol !== "https:" ||
		url.username ||
		url.password ||
		url.port ||
		!url.hostname.includes(".") ||
		PRIVATE_HOST.test(url.hostname)
	)
		throw new CloudSaveError("upload URL is not allowed");
	const res = await tapFetch(
		url,
		{
			method: "PUT",
			redirect: "manual",
			dispatcher: externalSafeAgent,
			headers: { "Content-Type": mime || "application/octet-stream" },
			body: new Uint8Array(zip),
		},
		TAPAPI_SAVE_TIMEOUT_MS,
	);
	if (!res.ok) throw new CloudSaveError(`S3 ${res.status}`, res.status);
}

function putFile(file: FileToken, zip: Buffer): Promise<void> {
	const provider = file.provider || "qiniu";
	if (provider === "qiniu") {
		const { token, key, bucket, upload_url } = file;
		if (!token || !key || !bucket || !upload_url)
			throw new CloudSaveError("fileTokens returned no Qiniu target");
		return qiniuPut({ token, key, bucket, upload_url }, zip);
	}
	if (provider === "s3") {
		if (!file.upload_url)
			throw new CloudSaveError("fileTokens returned no S3 URL");
		return s3Put(file.upload_url, file.mime_type, zip);
	}
	throw new CloudSaveError(`upload provider ${provider} is not supported`);
}

function hostOf(raw: string | undefined): string {
	try {
		return raw ? new URL(raw).host : "-";
	} catch {
		return "?";
	}
}

export type SaveUpload = {
	userId: string;
	rowId?: string;
	name?: string;
	zip: Buffer;
	summary: string;
};

export async function uploadCloudSave(
	session: string,
	global: boolean,
	save: SaveUpload,
	now = new Date(),
): Promise<{ fileId: string; rowId: string }> {
	const acl = { [save.userId]: { read: true, write: true } };
	const file = await lcCall<FileToken>(global, session, "/fileTokens", {
		method: "POST",
		body: {
			name: ".save",
			__type: "File",
			prefix: "gamesaves",
			ACL: acl,
			metaData: {
				size: save.zip.length,
				_checksum: md5Hex(save.zip),
				prefix: "gamesaves",
			},
		},
	});
	logger.info(
		`fileTokens ${global ? "gb" : "cn"} provider=${file.provider ?? "-"} host=${hostOf(file.upload_url)} keys=${Object.keys(file).sort().join(",")}`,
	);
	const fileId = file.objectId;
	if (!fileId) throw new CloudSaveError("fileTokens returned no file");
	const callback = (result: boolean) =>
		file.token
			? lcCall(global, session, "/fileCallback", {
					method: "POST",
					body: { result, token: file.token },
				})
			: Promise.resolve();
	try {
		await putFile(file, save.zip);
	} catch (err) {
		await callback(false).catch(() => undefined);
		throw err;
	}
	await callback(true);
	const row = {
		summary: save.summary,
		modifiedAt: { __type: "Date", iso: now.toISOString() },
		gameFile: pointer("_File", fileId),
		user: pointer("_User", save.userId),
		ACL: acl,
	};
	try {
		if (save.rowId) {
			await lcCall(
				global,
				session,
				`/classes/_GameSave/${encodeURIComponent(save.rowId)}`,
				{ method: "PUT", body: row },
			);
			return { fileId, rowId: save.rowId };
		}
		const created = await lcCall<{ objectId?: string }>(
			global,
			session,
			"/classes/_GameSave",
			{ method: "POST", body: { name: save.name || "save", ...row } },
		);
		if (!created.objectId)
			throw new CloudWriteError("the new cloud save has no objectId");
		return { fileId, rowId: created.objectId };
	} catch (err) {
		if (err instanceof CloudSaveError) throw err;
		throw new CloudWriteError(
			`the save write got no answer: ${err instanceof Error ? err.message : err}`,
		);
	}
}

export async function verifyCloudSave(
	session: string,
	global: boolean,
	written: { fileId: string; rowId: string },
	save: SaveUpload,
): Promise<CloudRow> {
	const rows = await readRows(session, global, save.userId);
	const row = rows.find((r) => r.objectId === written.rowId);
	if (!row || row.gameFile?.objectId !== written.fileId)
		throw new CloudSaveError("the cloud save does not point at the upload");
	if (row.summary !== save.summary)
		throw new CloudSaveError("the cloud save summary differs");
	const url = row.gameFile.url;
	const res = url
		? await fetchSaveFile(url, global).catch(() => undefined)
		: undefined;
	if (!res?.ok) {
		await res?.body?.cancel().catch(() => undefined);
		logger.warn(`uploaded save not re-read: ${res?.status ?? "no response"}`);
		return row;
	}
	if (Number(res.headers.get("content-length")) > SAVE_DOWNLOAD_MAX) {
		await res.body?.cancel().catch(() => undefined);
		throw new CloudSaveError("the uploaded save differs");
	}
	let actual: Buffer;
	if (!res.body) {
		const ab = await res.arrayBuffer();
		if (ab.byteLength > SAVE_DOWNLOAD_MAX)
			throw new CloudSaveError("the uploaded save differs");
		actual = Buffer.from(ab);
	} else {
		const reader = res.body.getReader();
		const chunks: Uint8Array[] = [];
		let total = 0;
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			total += value.byteLength;
			if (total > SAVE_DOWNLOAD_MAX) {
				await reader.cancel().catch(() => undefined);
				throw new CloudSaveError("the uploaded save differs");
			}
			chunks.push(value);
		}
		actual = Buffer.concat(chunks, total);
	}
	if (!actual.equals(save.zip))
		throw new CloudSaveError("the uploaded save differs");
	return row;
}
