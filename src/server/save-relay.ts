import QRCode from "qrcode";
import {
	cloudSyncFetch,
	cloudSyncReady,
	isCloudSyncToken,
} from "@/phi/lib/cloud-sync";
import { getToken } from "@/phi/lib/saves";
import { isTapUserId } from "./auth-tickets";
import { bindCloudSync, leftCloudSync } from "./bind";
import { getDataHost } from "./data-host";
import { logger } from "./logger";
import { loadManual } from "./manual";

export type RelayDevice = {
	id: string;
	device: string;
	assignedAt: string;
	expiresAt: string;
	config: string;
	qr: string;
};

type Lent = Omit<RelayDevice, "qr">;

type Listing = Omit<RelayDevices, "devices"> & { devices: Lent[] };

export type RelayDevices = {
	devices: RelayDevice[];
	max: number;
	now: string;
	leaseMinutes: number;
};

export type RelayErrCode =
	| "relay_unavailable"
	| "no_relay"
	| "relay_full"
	| "device_limit";

export type RelayErr = {
	error: RelayErrCode;
	status: number;
	retryMinutes?: number;
};

const SAID: readonly RelayErrCode[] = [
	"no_relay",
	"relay_full",
	"device_limit",
];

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
		retryAt?: string;
		code?: string;
	};
	if (!res.ok || !Array.isArray(body.devices)) {
		const code = SAID.find((c) => c === body.code);
		if (!code) logger.warn(`save relay ${res.status} ${body.code ?? "-"}`);
		if (!code) return { error: "relay_unavailable", status: 502 };
		const wait = Date.parse(body.retryAt ?? "") - Date.parse(body.now ?? "");
		return code === "relay_full" && wait > 0
			? {
					error: code,
					status: res.status,
					retryMinutes: Math.ceil(wait / 60_000),
				}
			: { error: code, status: res.status };
	}
	return {
		devices: body.devices,
		max: body.max ?? body.devices.length,
		now: body.now ?? new Date().toISOString(),
		leaseMinutes: body.leaseMinutes ?? 180,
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

async function ask<T>(
	send: () => Promise<Response>,
	parse: (res: Response) => Promise<T | RelayErr>,
): Promise<T | RelayErr> {
	try {
		return await parse(await send());
	} catch (err) {
		logger.warn(
			`save relay unreachable: ${err instanceof Error ? err.message : err}`,
		);
		return { error: "relay_unavailable", status: 502 };
	}
}

function fetchDevices(discordId: string) {
	return cloudSyncFetch(
		`/relay/devices?discordId=${encodeURIComponent(discordId)}`,
	);
}

export function relayDevices(discordId: string) {
	return ask(() => fetchDevices(discordId), read);
}

export function relayTunnels(discordId: string) {
	return ask(() => fetchDevices(discordId), readListing);
}

export function addRelayDevice(discordId: string, device: string) {
	return ask(
		() =>
			cloudSyncFetch("/relay/devices", {
				method: "POST",
				body: { discordId, device },
			}),
		read,
	);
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
	return !("error" in (await bindCloudSync(userId, found.token)));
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
