import {
	lookup as dnsLookup,
	type LookupAddress,
	type LookupOptions,
} from "node:dns";
import { isIP } from "node:net";
import {
	Agent,
	type Dispatcher,
	type HeadersInit,
	interceptors,
	setGlobalDispatcher,
	type RequestInit as UndiciRequestInit,
	fetch as undiciFetch,
} from "undici";

function isPrivateIpv4(ip: string): boolean {
	const parts = ip.split(".").map(Number);
	if (
		parts.length !== 4 ||
		parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
	)
		return true;
	const [a = 0, b = 0, c = 0] = parts;
	if (a === 0 || a === 10 || a === 127) return true;
	if (a === 100 && b >= 64 && b <= 127) return true;
	if (a === 169 && b === 254) return true;
	if (a === 172 && b >= 16 && b <= 31) return true;
	if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
	if (a === 192 && b === 168) return true;
	if (a === 198 && (b === 18 || b === 19)) return true;
	if (a >= 224) return true;
	return false;
}

export function isPrivateIp(raw: string): boolean {
	const ip =
		raw
			.trim()
			.replace(/^\[|\]$/g, "")
			.split("%")[0] ?? "";
	const v = isIP(ip);
	if (v === 4) return isPrivateIpv4(ip);
	if (v !== 6) return true;
	const low = ip.toLowerCase();
	if (low === "::" || low === "::1") return true;
	const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(low);
	if (mapped?.[1]) return isPrivateIpv4(mapped[1]);
	const hexMapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(low);
	if (hexMapped?.[1] && hexMapped[2]) {
		const hi = Number.parseInt(hexMapped[1], 16);
		const lo = Number.parseInt(hexMapped[2], 16);
		return isPrivateIpv4(`${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`);
	}
	const head = low.split(":")[0] || "0";
	const first = Number.parseInt(head, 16);
	if (!Number.isFinite(first)) return true;
	if ((first & 0xfe00) === 0xfc00) return true;
	if ((first & 0xffc0) === 0xfe80) return true;
	if ((first & 0xff00) === 0xff00) return true;
	if (first === 0x0064 && low.startsWith("64:ff9b:")) return true;
	return false;
}

export function safePublicLookup(
	hostname: string,
	options: LookupOptions,
	callback: (
		err: NodeJS.ErrnoException | null,
		address: string | LookupAddress[],
		family?: number,
	) => void,
) {
	dnsLookup(hostname, options, (err, address, family) => {
		if (err) {
			callback(err, "");
			return;
		}
		const list = Array.isArray(address)
			? address.map((a) => a.address)
			: [address];
		if (!list.length || list.some((ip) => isPrivateIp(ip))) {
			const blocked = Object.assign(
				new Error(`private IP refused for ${hostname}`),
				{ code: "ERR_PRIVATE_IP" },
			);
			callback(blocked, "");
			return;
		}
		callback(null, address, family);
	});
}

export const REQUEST_TIMEOUT_MS = 30_000;

export function socketTimeouts(
	ms = REQUEST_TIMEOUT_MS,
	connect?: Record<string, unknown>,
) {
	return {
		connectTimeout: ms,
		connect: { timeout: ms, ...connect },
	};
}

export const outgoingAgentDefaults = { allowH2: false as const };

export const RETRY_AFTER_CAP_MS = 2_000;

export function outgoingAgent(
	opts?: ConstructorParameters<typeof Agent>[0],
	{
		retry = true,
		blockPrivateIps = false,
	}: { retry?: boolean | "status"; blockPrivateIps?: boolean } = {},
): Dispatcher {
	const connect = blockPrivateIps
		? {
				...(typeof opts?.connect === "object" ? opts.connect : {}),
				lookup: safePublicLookup,
			}
		: opts?.connect;
	const agent = new Agent({
		...outgoingAgentDefaults,
		...opts,
		...(connect !== undefined ? { connect } : {}),
	});
	if (!retry) return agent;
	return agent.compose(
		interceptors.retry({
			maxRetries: 2,
			minTimeout: 100,
			maxTimeout: RETRY_AFTER_CAP_MS,
			methods: ["GET", "HEAD", "OPTIONS", "PUT", "DELETE"],
			...(retry === "status" ? { errorCodes: [], throwOnError: false } : {}),
		}),
	);
}

const defaultAgent = outgoingAgent({
	connections: 16,
	pipelining: 1,
	keepAliveTimeout: 10_000,
	keepAliveMaxTimeout: 30_000,
	headersTimeout: REQUEST_TIMEOUT_MS,
	bodyTimeout: REQUEST_TIMEOUT_MS,
	...socketTimeouts(),
});

setGlobalDispatcher(defaultAgent);

export type OutgoingInit = {
	method?: string;
	headers?: HeadersInit;
	body?: RequestInit["body"] | Buffer | Uint8Array | string;
	signal?: AbortSignal | null;
	dispatcher?: Dispatcher;
	redirect?: "follow" | "manual";
};

export async function outgoingFetch(
	url: string | URL,
	init: OutgoingInit = {},
): Promise<Response> {
	const res = await undiciFetch(String(url), {
		method: init.method,
		headers: init.headers,
		body: init.body as UndiciRequestInit["body"],
		signal: init.signal ?? undefined,
		dispatcher: init.dispatcher ?? defaultAgent,
		redirect: init.redirect ?? "follow",
	});
	return res as unknown as Response;
}

export function isTimeoutError(err: unknown): boolean {
	let cur: unknown = err;
	for (let i = 0; i < 4 && cur; i++) {
		if (!(cur instanceof Error)) return false;
		if (
			cur.name === "TimeoutError" ||
			cur.name === "AbortError" ||
			cur.name === "ConnectTimeoutError" ||
			cur.name === "HeadersTimeoutError" ||
			cur.name === "BodyTimeoutError"
		) {
			return true;
		}
		const code = (cur as { code?: string }).code;
		if (typeof code === "string" && /TIMEOUT/i.test(code)) return true;
		if (/timeout|timed out|aborted/i.test(cur.message)) return true;
		cur = cur.cause;
	}
	return false;
}

export function errCode(err: unknown): string | undefined {
	return err && typeof err === "object" && "code" in err
		? String((err as { code?: unknown }).code || "")
		: undefined;
}

export function errChain(err: unknown): string {
	const bits: string[] = [];
	let cur: unknown = err;
	for (let i = 0; i < 5 && cur; i++) {
		if (cur instanceof Error) {
			const code = errCode(cur);
			bits.push(
				[cur.name, cur.message, code]
					.filter((p) => p && p !== "undefined")
					.join(" "),
			);
			cur = cur.cause;
			continue;
		}
		bits.push(String(cur));
		break;
	}
	return bits.join(" <- ") || String(err);
}
