export const TAP_WAIT_PHASE = "taptap";
export const FRESH_SCRIPT_COOKIE = "phi-fresh-s";
const FRESH_SCRIPT_MAX_AGE_S = 70;

type TapWaitPayload = {
	error?: string;
	code?: string;
	status?: number | string;
	ok?: boolean;
	lastSynced?: string;
	phase?: string;
	[key: string]: unknown;
};

export function tapWaitFailed(
	res: { ok: boolean },
	data: TapWaitPayload,
): boolean {
	if (typeof data.status === "number" && data.status >= 400) return true;
	if (data.code || data.error) return true;
	if (data.ok === true) return false;
	return !res.ok;
}

export function tapWaitHttpStatus(
	res: { status: number },
	data: TapWaitPayload,
): number {
	return typeof data.status === "number" ? data.status : res.status;
}

export function keepFreshPointers(value: string) {
	if (typeof document === "undefined" || !/^[\w.~!-]+$/.test(value)) return;
	const secure = location.protocol === "https:" ? "; Secure" : "";
	// biome-ignore lint/suspicious/noDocumentCookie: not httpOnly; Cookie Store is not universal
	document.cookie = `${FRESH_SCRIPT_COOKIE}=${value}; Path=/; Max-Age=${FRESH_SCRIPT_MAX_AGE_S}; SameSite=Lax${secure}`;
}

export async function readJsonWithTapWait(
	res: Response,
	onTapWait: () => void,
): Promise<{ httpStatus: number; data: TapWaitPayload }> {
	const type = res.headers.get("content-type") || "";
	if (!type.includes("ndjson")) {
		const data = (await res.json().catch(() => ({}))) as TapWaitPayload;
		return { httpStatus: tapWaitHttpStatus(res, data), data };
	}
	if (!res.body) return { httpStatus: res.status, data: {} };
	const reader = res.body.getReader();
	const dec = new TextDecoder();
	let buf = "";
	let data: TapWaitPayload = {};
	let result = false;
	for (;;) {
		const { done, value } = await reader.read();
		if (value) buf += dec.decode(value, { stream: true });
		if (done) buf += dec.decode();
		const lines = buf.split("\n");
		buf = done ? "" : (lines.pop() ?? "");
		for (const line of lines) {
			const text = line.trim();
			if (!text) continue;
			let obj: TapWaitPayload;
			try {
				obj = JSON.parse(text) as TapWaitPayload;
			} catch {
				continue;
			}
			if (obj.phase === TAP_WAIT_PHASE) onTapWait();
			else if (typeof obj.fresh === "string") keepFreshPointers(obj.fresh);
			else {
				data = obj;
				result = true;
			}
		}
		if (done) break;
	}
	if (!result) data = { code: "stream_incomplete" };
	return { httpStatus: tapWaitHttpStatus(res, data), data };
}
