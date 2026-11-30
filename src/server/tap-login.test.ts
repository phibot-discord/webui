import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { kvKey } from "@/phi/lib/const";
import { TapApiError } from "@/phi/lib/tapapi";
import { finishTapLogin, peekTapLogin, startTapLogin } from "./tap-login";

const LOGIN = "a".repeat(32);
const QR_URL = "https://accounts.taptap.io/device?qrcode=1&user_code=abcd";
const kv = new Map<string, string>();
let qrResult: unknown = null;
let logins = 0;

const db = {
	get: async (key: string) => kv.get(key),
	set: async (
		key: string,
		value: string,
		opts?: number | { nx?: boolean; ttlMs?: number },
	) => {
		if (typeof opts === "object" && opts.nx && kv.has(key)) return null;
		kv.set(key, value);
		return "OK";
	},
	del: async (...keys: string[]) => {
		for (const k of keys) kv.delete(k);
		return keys.length;
	},
};
(globalThis as Record<string, unknown>).__phiDataHost = Promise.resolve({
	db,
	store: db,
	rt: {
		getQRcode: {
			getRequest: async () => ({
				deviceId: "dev",
				data: {
					device_code: "code",
					expires_in: 120,
					qrcode_url: QR_URL,
					interval: 3,
				},
			}),
			getQRcode: async (url: string) => Buffer.from(`png ${url}`),
			checkQRCodeResult: async () => {
				if (qrResult instanceof Error) throw qrResult;
				return qrResult;
			},
			login: async () => {
				logins += 1;
				return {};
			},
		},
	},
});

const QR = kvKey("webTapLogin", LOGIN);
const LOCK = kvKey("webTapLoginLock", LOGIN);
const qrSession = JSON.stringify({ deviceId: "d", data: {}, global: false });

beforeEach(() => {
	kv.clear();
	logins = 0;
	qrResult = { success: false, data: { error: "authorization_pending" } };
});

test("a sign-in start replies with the QR picture and stores only what the poll reads", async () => {
	assert.deepEqual(await startTapLogin(LOGIN, "gb"), {
		expiresIn: 120,
		intervalMs: 3000,
		openUrl: QR_URL,
		qr: `data:image/png;base64,${Buffer.from(`png ${QR_URL}`).toString("base64")}`,
	});
	assert.deepEqual(JSON.parse(kv.get(QR) ?? "null"), {
		deviceId: "dev",
		data: { device_code: "code", qrcode_url: QR_URL },
		global: true,
	});
	assert.deepEqual(await peekTapLogin(LOGIN), { status: "waiting" });
});

test("a pending sign-in waits, then shows the scan", async () => {
	kv.set(QR, qrSession);
	assert.deepEqual(await peekTapLogin(LOGIN), { status: "waiting" });
	qrResult = { success: false, data: { error: "authorization_waiting" } };
	assert.deepEqual(await peekTapLogin(LOGIN), { status: "scanned" });
});

test("a sign-in poll TapTap rate limits keeps waiting, flagged", async () => {
	kv.set(QR, qrSession);
	qrResult = new TapApiError("TapAPI 429 Too Many Requests", false, 429);
	assert.deepEqual(await peekTapLogin(LOGIN), {
		status: "waiting",
		rateLimited: true,
	});
	assert.equal(kv.has(QR), true);
});

test("a confirmed scan comes back to finish", async () => {
	kv.set(QR, qrSession);
	qrResult = { success: true, data: { kid: "k", access_token: "a" } };
	assert.deepEqual(await peekTapLogin(LOGIN), {
		resume: { result: qrResult, useGlobal: false },
	});
});

test("a denied or expired code ends the sign-in", async () => {
	kv.set(QR, qrSession);
	qrResult = { success: false, data: { error: "access_denied" } };
	assert.deepEqual(await peekTapLogin(LOGIN), {
		error: "qr_expired",
		status: 410,
	});
	assert.equal(kv.has(QR), false);
});

test("a used code while another poll finishes keeps waiting", async () => {
	kv.set(QR, qrSession);
	kv.set(LOCK, "1");
	qrResult = { success: false, data: { error: "invalid_grant" } };
	assert.deepEqual(await peekTapLogin(LOGIN), { status: "scanned" });
	assert.equal(kv.has(QR), true);
});

test("no sign-in under this cookie is expired", async () => {
	assert.deepEqual(await peekTapLogin(LOGIN), {
		error: "qr_expired",
		status: 410,
	});
});

test("only one poll finishes a sign-in", async () => {
	kv.set(QR, qrSession);
	kv.set(LOCK, "1");
	const out = await finishTapLogin(LOGIN, {
		result: { success: true, data: { kid: "k", access_token: "a" } },
		useGlobal: false,
	});
	assert.deepEqual(out, { error: "qr_busy", status: 409 });
	assert.equal(logins, 0, "TapTap is not asked twice");
});
