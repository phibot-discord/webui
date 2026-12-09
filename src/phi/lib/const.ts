export const ALL_LEVEL = ["EZ", "HD", "IN", "AT", "LEGACY"] as const;
export const LEVEL = ["EZ", "HD", "IN", "AT"] as const;
export type LevelKind = (typeof LEVEL)[number];

export const LEVEL_NUM: Record<string, number> = {
	EZ: 0,
	HD: 1,
	IN: 2,
	AT: 3,
	LEGACY: 4,
};

export const PHI_KV = "phi";

export function kvKey(...parts: Array<string | number>) {
	return `${PHI_KV}:${parts.map(String).join(":")}`;
}

export const PHI_SYNC_ORIGIN = "https://phi-sync.miyuki-yue.dev";

export const PHI_CHART_TAG_API = (
	process.env.PHI_CHART_TAG_API || PHI_SYNC_ORIGIN
).replace(/\/+$/, "");

export const PHI_PROXY_KEY = process.env.PHI_PROXY_KEY?.trim() || "";
export const PROXY_KEY_HEADER = "x-phi-proxy-key";

const DIRECT_UPSTREAM_HOSTS =
	/(^|\.)(phib19\.top|tapapis\.cn|tapfiles\.cn|tapapis\.com)$/i;
const LEGACY_SYNC_HOST = "sync.phibot.dev";

export function isProxyHost(url: string | URL): boolean {
	try {
		const u = typeof url === "string" ? new URL(url) : url;
		if (u.protocol !== "https:" && u.protocol !== "http:") return false;
		const host = u.hostname.toLowerCase();
		if (DIRECT_UPSTREAM_HOSTS.test(host)) return false;
		const syncHost = new URL(PHI_SYNC_ORIGIN).hostname.toLowerCase();
		if (
			host === syncHost ||
			host === LEGACY_SYNC_HOST ||
			host.endsWith(".workers.dev")
		) {
			return true;
		}
		const configured = process.env.PHI_CHART_TAG_API?.trim();
		if (configured) {
			try {
				if (host === new URL(configured).hostname.toLowerCase()) return true;
			} catch {}
		}
		return false;
	} catch {
		return false;
	}
}
