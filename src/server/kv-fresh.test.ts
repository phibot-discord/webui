import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import test from "node:test";
import { POST as bindPoll } from "@/app/api/bind/poll/route";
import { POST as bindToken } from "@/app/api/bind/token/route";
import { GET } from "@/app/api/card/[kind]/route";
import { POST } from "@/app/api/notes/route";
import { POST as refresh } from "@/app/api/refresh/route";
import { setSessionForTest } from "@/auth";
import { setRequestLocaleForTest } from "@/i18n/server";
import { readJsonWithTapWait } from "@/lib/tap-wait";
import { initCredentials } from "@/phi/lib/credentials";
import { getNotes, patchNotes } from "@/phi/lib/notes";
import type { PhiRuntime } from "@/phi/lib/runtime";
import { Save } from "@/phi/lib/save";
import {
	getToken,
	readSaveRaw,
	resetSaveBlobMemForTest,
} from "@/phi/lib/saves";
import { unbindAccount } from "./bind";
import { loadBound, saveRevision } from "./bound";
import { renderCard } from "./cards";
import { claimCooldown, cooldownRemaining } from "./cooldown";
import { type DataHost, hostLib } from "./data-host";
import { type FreshJar, freshHooks } from "./fresh-cookie";
import { createKv, freshCopyKey, freshDigest, type RemoteKv } from "./kv";
import { loadManual, resetManualMemForTest } from "./manual";
import { resetRateLimitForTest } from "./rate-limit";
import {
	createShare,
	getShareSlug,
	resetShareMemForTest,
	userIdForSlug,
} from "./share";
import { markSongInfoReadyForTest } from "./song-info";
import { tapWaitNdjson } from "./tap-stream";

process.env.AUTH_SECRET ||= "k".repeat(32);

const EDGE_MS = 60_000;

function cloudflare() {
	const truth = new Map<string, { value: string; exp?: number }>();
	const edge = new Map<string, { value: string | undefined; until: number }>();
	const now = () => Date.now();
	const stored = (key: string) => {
		const hit = truth.get(key);
		if (!hit) return undefined;
		if (hit.exp != null && hit.exp <= now()) {
			truth.delete(key);
			return undefined;
		}
		return hit.value;
	};
	const remote: RemoteKv = {
		label: "cf",
		getRaw: async (key) => {
			const cached = edge.get(key);
			if (cached && cached.until > now()) return cached.value;
			const value = stored(key);
			edge.set(key, { value, until: now() + EDGE_MS });
			return value;
		},
		putRaw: async (key, value, ttlSec) => {
			truth.set(key, {
				value,
				exp: ttlSec ? now() + ttlSec * 1000 : undefined,
			});
		},
		delRaw: async (key) => {
			truth.delete(key);
		},
		listRaw: async (prefix) =>
			[...truth.keys()]
				.filter((k) => k.startsWith(prefix))
				.map((name) => ({ name })),
	};
	const main = (key: string) => {
		const raw = stored(key);
		return raw == null ? undefined : (JSON.parse(raw) as { d: string }).d;
	};
	return { remote, truth, main };
}

const jars = new AsyncLocalStorage<FreshJar>();
const hooks = freshHooks(async () => jars.getStore());

function browser() {
	const cookies = new Map<string, { value: string; until: number }>();
	const keep = (name: string, value: string, maxAge: number) => {
		cookies.set(name, { value, until: Date.now() + maxAge * 1000 });
	};
	const live = () => [...cookies].filter(([, c]) => c.until > Date.now());
	const request = <T>(fn: () => Promise<T>): Promise<T> => {
		const sent = live();
		let open = true;
		const jar: FreshJar = {
			get: (name) => {
				const hit = sent.find(([n]) => n === name);
				return hit ? { value: hit[1].value } : undefined;
			},
			set: (name, value, options) => {
				if (open) keep(name, value, options.maxAge);
			},
		};
		return jars.run(jar, fn).finally(() => {
			open = false;
		});
	};
	return {
		request,
		stream(work: () => Promise<Record<string, unknown>>) {
			return this.post(async () => tapWaitNdjson("u", work));
		},
		async post(send: () => Promise<Response>) {
			const res = await request(send);
			const g = globalThis as Record<string, unknown>;
			g.location = { protocol: "https:" };
			g.document = {
				set cookie(line: string) {
					const [pair = "", ...attrs] = line.split("; ");
					const eq = pair.indexOf("=");
					const age = attrs.find((a) => a.startsWith("Max-Age="));
					keep(pair.slice(0, eq), pair.slice(eq + 1), Number(age?.slice(8)));
				},
			};
			try {
				return (await readJsonWithTapWait(res, () => undefined)).data;
			} finally {
				delete g.document;
				delete g.location;
			}
		},
		has: (name: string) => live().some(([n]) => n === name),
	};
}

async function withClock<T>(fn: (clock: { now: number }) => Promise<T>) {
	const orig = Date.now;
	const clock = { now: 1_800_000_000_000 };
	Date.now = () => clock.now;
	try {
		return await fn(clock);
	} finally {
		Date.now = orig;
	}
}

function functions() {
	const cf = cloudflare();
	return {
		cf,
		a: createKv(cf.remote, hooks),
		b: createKv(cf.remote, hooks),
	};
}

test("without a pointer the other function keeps the old value, token and miss for up to a minute", async () => {
	await withClock(async (clock) => {
		const { a, b } = functions();
		const me = browser();
		await a.store.set("phi:userToken:u1", "OLDTOKEN");
		await a.store.set("phi:notes:u1", "old");
		assert.equal(await b.store.get("phi:userToken:u1"), "OLDTOKEN");
		assert.equal(await b.store.get("phi:notes:u1"), "old");
		assert.equal(await b.store.get("phi:manualSave:u1"), null);
		clock.now += 1_000;
		await me.request(async () => {
			await a.store.set("phi:userToken:u1", "NEWTOKEN");
			await a.store.set("phi:notes:u1", "new");
			await a.store.set("phi:manualSave:u1", "made");
		});
		clock.now += 30_000;
		const other = browser();
		await other.request(async () => {
			assert.equal(await b.store.get("phi:userToken:u1"), "OLDTOKEN");
			assert.equal(await b.store.get("phi:notes:u1"), "old");
			assert.equal(await b.store.get("phi:manualSave:u1"), null);
		});
	});
});

test("with the pointer the writer's browser reads a write, an overwrite, a delete and a miss-then-write at once", async () => {
	await withClock(async (clock) => {
		const { a, b } = functions();
		const me = browser();
		await a.store.set("phi:notes:u2", "v1");
		assert.equal(await b.store.get("phi:notes:u2"), "v1");
		assert.equal(await b.store.get("phi:manualSave:u2"), null);
		clock.now += 500;
		await me.request(() => a.store.set("phi:notes:u2", "v2"));
		assert.ok(me.has("phi-fresh"));
		assert.equal(await me.request(() => b.store.get("phi:notes:u2")), "v2");
		clock.now += 500;
		await me.request(() => a.store.set("phi:notes:u2", "v3"));
		assert.equal(await me.request(() => b.store.get("phi:notes:u2")), "v3");
		clock.now += 500;
		await me.request(() => a.store.del("phi:notes:u2"));
		assert.equal(await me.request(() => b.store.get("phi:notes:u2")), null);
		assert.equal(await b.store.get("phi:notes:u2"), "v1", "others: stale");
		await me.request(() => a.store.set("phi:manualSave:u2", "made"));
		assert.equal(
			await me.request(() => b.store.get("phi:manualSave:u2")),
			"made",
		);
		assert.equal(await b.store.get("phi:manualSave:u2"), null);
	});
});

test("a patch on one function right after a patch on another keeps both changes when the pointer comes along", async () => {
	await withClock(async (clock) => {
		const { cf, a, b } = functions();
		await a.db.set("phi:notes:u3", JSON.stringify({ cardQuality: "fast" }));
		await getNotes(b.db, "u3");
		clock.now += 1_000;
		const me = browser();
		await me.request(() => patchNotes(a.db, "u3", { showTagAnalysis: false }));
		await me.request(() => patchNotes(b.db, "u3", { peerWait: true }));
		const kept = JSON.parse(cf.main("phi:notes:u3") ?? "{}");
		assert.equal(kept.showTagAnalysis, false);
		assert.equal(kept.peerWait, true);

		await a.db.set("phi:notes:u4", JSON.stringify({ cardQuality: "fast" }));
		await getNotes(b.db, "u4");
		clock.now += 1_000;
		await browser().request(() =>
			patchNotes(a.db, "u4", { showTagAnalysis: false }),
		);
		await browser().request(() => patchNotes(b.db, "u4", { peerWait: true }));
		const lost = JSON.parse(cf.main("phi:notes:u4") ?? "{}");
		assert.equal(lost.peerWait, true);
		assert.equal(lost.showTagAnalysis, true, "without it B wrote over A");
	});
});

test("after the window a plain read sees the new state", async () => {
	await withClock(async (clock) => {
		const { a, b } = functions();
		const me = browser();
		assert.equal(await b.store.get("phi:userToken:u5"), null);
		await me.request(() => a.store.set("phi:userToken:u5", "TOKEN"));
		clock.now += 66_000;
		assert.equal(me.has("phi-fresh"), true, "cookie outlives the window");
		assert.equal(
			await me.request(() => b.store.get("phi:userToken:u5")),
			"TOKEN",
		);
		assert.equal(await b.store.get("phi:userToken:u5"), "TOKEN");
		clock.now += 5_000;
		assert.equal(me.has("phi-fresh"), false, "and then expires");
	});
});

test("a cooldown claimed on one function is seen by the other, with its time left", async () => {
	await withClock(async (clock) => {
		const { a, b } = functions();
		const me = browser();
		const key = "phi:webRefresh:u6";
		assert.equal(await b.store.ttlMs(key), -2);
		await me.request(async () => {
			assert.equal((await claimCooldown(a.store, key, 120_000)).ok, true);
		});
		clock.now += 10_000;
		await me.request(async () => {
			assert.equal(await cooldownRemaining(b.store, key), 110_000);
			assert.equal((await claimCooldown(b.store, key, 120_000)).ok, false);
		});
		await browser().request(async () => {
			assert.equal(await cooldownRemaining(b.store, key), 0, "others: stale");
		});
	});
});

test("a stream's writes reach the browser as one pointer list at its end, and a request during it spoils nothing", async () => {
	await withClock(async (clock) => {
		const { cf, a, b } = functions();
		const me = browser();
		assert.equal(await b.store.get("phi:userToken:u7"), null);
		await a.store.set("phi:save:TOKEN7", "old save");
		assert.equal(await b.store.get("phi:save:TOKEN7"), "old save");
		const data = await me.stream(async () => {
			await me.request(async () => {
				assert.equal(await b.store.get("phi:userToken:u7"), null);
			});
			clock.now += 5_000;
			await a.store.set("phi:save:TOKEN7", "new save");
			await a.store.set("phi:userToken:u7", "FIRST");
			await a.store.set("phi:userToken:u7", "TOKEN7");
			await me.request(async () => {
				assert.equal(await b.store.get("phi:userToken:u7"), null, "not yet");
			});
			await a.store.del("phi:webQr:u7");
			return { ok: true };
		});
		assert.deepEqual(data, { ok: true });
		assert.equal(me.has("phi-fresh-s"), true);
		assert.equal(me.has("phi-fresh"), false);
		const digest = freshDigest("phi:userToken:u7");
		const copies = [...cf.truth.keys()].filter((k) => k.endsWith(digest));
		assert.equal(copies.length, 2, "each write has a copy of its own");
		clock.now += 1_000;
		await me.request(async () => {
			assert.equal(await b.store.get("phi:userToken:u7"), "TOKEN7");
			assert.equal(await b.store.get("phi:save:TOKEN7"), "new save");
			assert.equal(await b.store.get("phi:webQr:u7"), null);
		});
		assert.equal(await b.store.get("phi:userToken:u7"), null, "others: stale");
	});
});

test("a stream that fails still hands over the pointers of the writes it made", async (t) => {
	t.mock.method(console, "error", () => {});
	setRequestLocaleForTest("en");
	t.after(() => setRequestLocaleForTest());
	await withClock(async (clock) => {
		const { a, b } = functions();
		const me = browser();
		assert.equal(await b.store.get("phi:webRefresh:u77"), null);
		clock.now += 1_000;
		const data = await me.stream(async () => {
			await a.store.set("phi:webRefresh:u77", "1", { ttlMs: 120_000 });
			throw new Error("TapTap down");
		});
		assert.equal(data.code, "refresh_failed");
		assert.equal(
			await me.request(() => b.store.get("phi:webRefresh:u77")),
			"1",
		);
	});
});

test("a pointer older than this function's own write is not used", async () => {
	await withClock(async (clock) => {
		const { a, b } = functions();
		const me = browser();
		await me.request(() => a.store.set("phi:hisb30:u8", "from A"));
		clock.now += 1_000;
		await me.request(async () => {
			await b.store.set("phi:hisb30:u8", "from B");
			assert.equal(await b.store.get("phi:hisb30:u8"), "from B");
			await b.store.del("phi:hisb30:u8");
			assert.equal(await b.store.get("phi:hisb30:u8"), null);
		});
	});
});

test("a pointed read skips this function's own older write, its miss marker and its cached reads", async () => {
	await withClock(async (clock) => {
		const { a, b } = functions();
		const me = browser();
		await b.store.set("phi:notes:u9", "B wrote");
		await b.store.del("phi:manualSave:u9");
		await b.store.set("phi:webCardEpoch:u9", "1");
		assert.equal(await b.store.get("phi:webCardEpoch:u9"), "1");
		clock.now += 1_000;
		await me.request(async () => {
			await a.store.set("phi:notes:u9", "A wrote");
			await a.store.set("phi:manualSave:u9", "A made");
			await a.store.set("phi:webCardEpoch:u9", "2");
		});
		await me.request(async () => {
			assert.equal(await b.store.get("phi:notes:u9"), "A wrote");
			assert.equal(await b.store.get("phi:manualSave:u9"), "A made");
			assert.equal(await b.store.get("phi:webCardEpoch:u9"), "2");
		});
		assert.equal(
			await b.store.get("phi:webCardEpoch:u9"),
			"1",
			"others still get this function's cached read",
		);
	});
});

test("a pointed read leaves nothing behind that could answer for the key after the window", async () => {
	await withClock(async (clock) => {
		const { cf, a, b } = functions();
		const me = browser();
		await a.store.set("phi:webCardEpoch:u10", "1");
		clock.now += 1_000;
		await me.request(() => a.store.set("phi:webCardEpoch:u10", "2"));
		clock.now += 50_000;
		assert.equal(
			await me.request(() => b.store.get("phi:webCardEpoch:u10")),
			"2",
		);
		clock.now += 16_000;
		await cf.remote.putRaw("phi:webCardEpoch:u10", JSON.stringify({ d: "3" }));
		clock.now += 1_000;
		assert.equal(
			await me.request(() => b.store.get("phi:webCardEpoch:u10")),
			"3",
		);
	});
});

test("a copy that cannot be written leaves the main write standing and records no pointer", async (t) => {
	t.mock.method(console, "warn", () => {});
	await withClock(async () => {
		const { cf, a } = functions();
		const putRaw = cf.remote.putRaw;
		cf.remote.putRaw = async (key, value, ttl, opts) => {
			if (key.includes(":fresh:")) throw new Error("KV PUT 500");
			return putRaw(key, value, ttl, opts);
		};
		const me = browser();
		await me.request(() => a.store.set("phi:notes:u11", "kept"));
		assert.equal(cf.main("phi:notes:u11"), "kept");
		assert.equal(me.has("phi-fresh"), false);
	});
});

test("a copy is taken only for the key it was written for", async () => {
	await withClock(async (clock) => {
		const { cf, a, b } = functions();
		const me = browser();
		await a.store.set("phi:notes:u12", "main");
		assert.equal(await b.store.get("phi:notes:u12"), "main");
		clock.now += 1_000;
		await me.request(() => a.store.set("phi:notes:u12", "copied"));
		const [copyKey] = [...cf.truth.keys()].filter((k) => k.includes(":fresh:"));
		assert.ok(copyKey);
		const nonce = copyKey.split(":")[2] ?? "";
		assert.equal(copyKey, freshCopyKey("phi:notes:u12", nonce));
		await cf.remote.putRaw(
			copyKey,
			JSON.stringify({ k: "phi:notes:other", w: Date.now(), d: "wrong" }),
		);
		assert.equal(
			await me.request(() => b.store.get("phi:notes:u12")),
			"main",
			"a mismatched copy falls back to the plain read",
		);
	});
});

test("no hooks, or keys outside the list, write no copies", async () => {
	await withClock(async () => {
		const cf = cloudflare();
		const plain = createKv(cf.remote);
		const fresh = createKv(cf.remote, hooks);
		const me = browser();
		await me.request(async () => {
			await plain.store.set("phi:notes:u13", "x");
			await fresh.store.set("phi:suonasiBotToken:v1", "{}");
			await fresh.store.set("phi:infoFile", "{}");
		});
		assert.equal(
			[...cf.truth.keys()].some((k) => k.includes(":fresh:")),
			false,
		);
		assert.equal(me.has("phi-fresh"), false);
	});
});

const JPEG = Buffer.from("fake-jpeg");
const TOKEN = "abcdefghijklmnopqrstuvwxy";
const g = globalThis as Record<string, unknown>;

function hostOf(kv: ReturnType<typeof createKv>) {
	const save = {
		saveInfo: {
			gameFile: { url: "https://example.test/save.zip" },
			modifiedAt: { iso: "2026-01-01T00:00:00.000Z" },
			summary: {
				rankingScore: 15,
				challengeModeRank: 0,
				updatedAt: "2026-01-01T00:00:00.000Z",
			},
			PlayerId: "p",
		},
	};
	return {
		db: kv.db,
		store: kv.store,
		rt: {
			store: initCredentials(kv.store),
			fCompute: {
				convertRichText: (s: unknown) => String(s ?? ""),
				formatDate: (v: unknown) => String(v),
				rks: () => 0,
			},
			getInfo: {
				resources: "/nonexistent-phi-res",
				raw: () => undefined,
				getill: () => "",
			},
		},
		lib: {
			...hostLib(kv.store),
			loadSaveByToken: async () => save,
		},
	};
}

function serveFrom(kv: ReturnType<typeof createKv>) {
	g.__phiDataHost = Promise.resolve(hostOf(kv));
}

function cardRequest() {
	return GET(new Request("http://localhost/api/card/hisb30?locale=en"), {
		params: Promise.resolve({ kind: "hisb30" }),
	});
}

function notesRequest(body: unknown) {
	return POST(
		new Request("http://localhost/api/notes", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		}),
	);
}

test("a card option saved on one function redraws the card on the next request to another", async () => {
	await withClock(async (clock) => {
		resetRateLimitForTest();
		const { cf, a, b } = functions();
		Object.defineProperty(globalThis, "__phiWebHost", {
			configurable: true,
			get: () =>
				Promise.resolve({
					...hostOf(b),
					catalog: { randomIll: () => "" },
					render: async () => ({
						bytes: JPEG,
						mime: "image/jpeg",
						ext: "jpg",
						width: 800,
						height: 900,
					}),
				}),
			set: () => undefined,
		});
		await a.store.set("phi:userToken:u20", TOKEN);
		await a.db.set("phi:notes:u20", JSON.stringify({ allowApiUsage: false }));
		setSessionForTest("u20");
		const me = browser();
		try {
			serveFrom(b);
			const before = await me.request(cardRequest);
			assert.equal(before.status, 200);
			const stale = before.headers.get("etag");
			assert.ok(stale);
			clock.now += 1_000;
			serveFrom(a);
			const saved = await me.request(() => notesRequest({ b30AvgKind: "all" }));
			assert.equal(saved.status, 200);
			assert.equal(me.has("phi-fresh"), true, "the response sets the cookie");
			const stored = JSON.parse(cf.main("phi:notes:u20") ?? "{}");
			assert.equal(stored.allowApiUsage, true);
			assert.equal(stored.b30AvgKind, "all");
			serveFrom(b);
			const after = await me.request(cardRequest);
			const fresh = after.headers.get("etag");
			assert.ok(fresh);
			assert.notEqual(fresh, stale, "a new ETag, so the card is redrawn");
			const elsewhere = await browser().request(cardRequest);
			assert.equal(elsewhere.headers.get("etag"), stale, "others: stale");
			clock.now += 66_000;
			const later = await browser().request(cardRequest);
			assert.equal(later.headers.get("etag"), fresh);
		} finally {
			setSessionForTest();
		}
	});
});

test("an unbind on one function is seen by the next page and card on another, past the token memo", async () => {
	await withClock(async (clock) => {
		const { a, b } = functions();
		const rtB = hostOf(b).rt as unknown as PhiRuntime;
		const libB = hostLib(b.store);
		await a.store.set("phi:userToken:u21", TOKEN);
		assert.equal(await libB.getBoundToken(rtB, "u21"), TOKEN);
		clock.now += 1_000;
		const me = browser();
		serveFrom(a);
		assert.deepEqual(await me.request(() => unbindAccount("u21")), {
			ok: true,
		});
		await me.request(async () => {
			assert.equal(await getToken(rtB, "u21"), undefined);
			assert.equal(await libB.getBoundToken(rtB, "u21"), undefined);
		});
		assert.equal(await getToken(rtB, "u21"), TOKEN, "others: stale");

		await a.store.set("phi:userToken:u22", TOKEN);
		assert.equal(await libB.getBoundToken(rtB, "u22"), TOKEN);
		await me.request(() => a.store.del("phi:userToken:u22"));
		assert.equal(await libB.getBoundToken(rtB, "u22"), TOKEN, "memo");
		assert.equal(
			await me.request(() => libB.getBoundToken(rtB, "u22")),
			undefined,
			"the pointer skips the memo",
		);
	});
});

test("the manual and save memos give way to a pointer", async () => {
	await withClock(async (clock) => {
		const { a, b } = functions();
		const me = browser();
		const old = { v: 1, playerId: "Old", records: [], updatedAt: "x", rks: 1 };
		await a.db.set("phi:manualSave:u23", JSON.stringify(old));
		assert.equal((await loadManual(b.db, "u23"))?.playerId, "Old");
		await a.db.set("phi:save:SAVETOKEN23", "old blob");
		assert.equal(await readSaveRaw(b.db, "SAVETOKEN23"), "old blob");
		clock.now += 1_000;
		await me.request(async () => {
			await a.db.set(
				"phi:manualSave:u23",
				JSON.stringify({ ...old, playerId: "New" }),
			);
			await a.db.set("phi:save:SAVETOKEN23", "new blob");
		});
		const memo = { memo: true };
		assert.equal((await loadManual(b.db, "u23", memo))?.playerId, "Old");
		assert.equal(await readSaveRaw(b.db, "SAVETOKEN23", memo), "old blob");
		await me.request(async () => {
			assert.equal((await loadManual(b.db, "u23", memo))?.playerId, "New");
			assert.equal(await readSaveRaw(b.db, "SAVETOKEN23", memo), "new blob");
		});
	});
});

test("sharing twice through two functions gives one link, and a revoke beats the slug memo for its owner", async () => {
	await withClock(async (clock) => {
		resetShareMemForTest();
		const { a, b } = functions();
		const me = browser();
		serveFrom(b);
		assert.equal(await getShareSlug("u24"), undefined);
		clock.now += 1_000;
		serveFrom(a);
		const slug = await me.request(() => createShare("u24"));
		serveFrom(b);
		assert.equal(await me.request(() => createShare("u24")), slug);
		assert.equal(await userIdForSlug(slug), "u24", "a viewer, at once");
		clock.now += 1_000;
		await me.request(async () => {
			await a.db.set("phi:webShareUser:u24", "");
			await a.db.del(`phi:webShare:${slug}`);
		});
		assert.equal(
			await userIdForSlug(slug),
			"u24",
			"others: this process's memo",
		);
		assert.equal(await me.request(() => userIdForSlug(slug)), undefined);
	});
});

const OLD_FILE = {
	url: "https://example.test/old.zip",
	iso: "2026-01-01T00:00:00.000Z",
};
const NEW_FILE = {
	url: "https://example.test/new.zip",
	iso: "2026-03-01T00:00:00.000Z",
};
let cloudFile = NEW_FILE;
let duringDownload: (() => Promise<void>) | undefined;
let qrToken = "";

function saveInfoOf(f: typeof OLD_FILE) {
	return {
		gameFile: { url: f.url },
		modifiedAt: { iso: f.iso },
		summary: { rankingScore: 15, challengeModeRank: 0, updatedAt: f.iso },
		PlayerId: "Player",
	};
}

function blobOf(f: typeof OLD_FILE, token: string) {
	return JSON.stringify({
		session: token,
		global: false,
		saveInfo: saveInfoOf(f),
		playerInfo: {},
		gameRecord: {},
		Recordver: 1,
	});
}

class CloudUser {
	saveInfo = saveInfoOf(cloudFile);
	playerInfo = {};
	gameRecord = {};
	Recordver = 1;
	constructor(
		readonly session: string,
		readonly global = false,
	) {}
	async getSaveInfo() {
		return this.saveInfo;
	}
	async buildRecord() {
		await duringDownload?.();
	}
}

function liveHost(kv: ReturnType<typeof createKv>) {
	return {
		db: kv.db,
		store: kv.store,
		rt: {
			PhigrosUser: CloudUser,
			Save,
			store: initCredentials(kv.store),
			getQRcode: {
				checkQRCodeResult: async () => ({ success: true }),
				getSessionToken: async () => qrToken,
			},
		},
		lib: hostLib(kv.store),
	} as unknown as DataHost;
}

const REV = {
	old: saveRevision(new Save(JSON.parse(blobOf(OLD_FILE, TOKEN)))),
	new: saveRevision(new Save(JSON.parse(blobOf(NEW_FILE, TOKEN)))),
};

async function pageAndCard(host: DataHost, userId: string) {
	g.__phiDataHost = Promise.resolve(host);
	const bound = await loadBound(host, userId);
	const card = await renderCard(userId, "b30", {
		locale: "en",
		ifNoneMatch: "*",
	});
	return {
		rev: "error" in bound ? bound.error : saveRevision(bound.save),
		token: "error" in bound ? undefined : bound.token,
		etag: "error" in card ? card.error : card.etag,
	};
}

async function warm(host: DataHost, userId: string, token: string) {
	const seen = await pageAndCard(host, userId);
	await host.db.get(`phi:history:${token}`);
	await host.db.get(`phi:hisb30:${userId}`);
	await host.store.ttlMs(`phi:webRefresh:${userId}`);
	await host.store.get(`phi:webCardEpoch:${userId}`);
	return seen;
}

function flowSetup(userId: string) {
	resetSaveBlobMemForTest();
	resetManualMemForTest();
	resetRateLimitForTest();
	markSongInfoReadyForTest();
	setRequestLocaleForTest("en");
	setSessionForTest(userId);
	cloudFile = NEW_FILE;
	const fns = functions();
	return { ...fns, hostA: liveHost(fns.a), hostB: liveHost(fns.b) };
}

function flowTeardown() {
	duringDownload = undefined;
	setSessionForTest();
	setRequestLocaleForTest();
}

async function checkAfter(
	me: ReturnType<typeof browser>,
	hostB: DataHost,
	userId: string,
	clock: { now: number },
	before: Awaited<ReturnType<typeof pageAndCard>>,
	token: string,
) {
	resetSaveBlobMemForTest();
	resetManualMemForTest();
	const elsewhere = await browser().request(() => pageAndCard(hostB, userId));
	assert.deepEqual(
		elsewhere,
		before,
		"without the cookie: still the old state",
	);
	const mine = await me.request(() => pageAndCard(hostB, userId));
	assert.equal(mine.rev, REV.new, "with the cookie: the new save at once");
	assert.equal(mine.token, token);
	assert.notEqual(mine.etag, before.etag, "and a card key for it");
	clock.now += 61_000;
	const later = await browser().request(() => pageAndCard(hostB, userId));
	assert.deepEqual(later, mine, "after the window everyone agrees");
}

test("save Refresh: after /api/refresh on one function, the page and the card on another load the new save at once", async () => {
	await withClock(async (clock) => {
		const { a, hostA, hostB } = flowSetup("r40");
		try {
			await a.store.set("phi:userToken:r40", TOKEN);
			await a.store.set(`phi:save:${TOKEN}`, blobOf(OLD_FILE, TOKEN));
			const before = await warm(hostB, "r40", TOKEN);
			assert.equal(before.rev, REV.old);
			const me = browser();
			let midway = "";
			duringDownload = async () => {
				const got = await me.request(() => loadBound(hostB, "r40"));
				midway = "error" in got ? got.error : saveRevision(got.save);
			};
			clock.now += 1_000;
			g.__phiDataHost = Promise.resolve(hostA);
			const data = await me.post(() =>
				refresh(
					new Request("http://localhost/api/refresh", { method: "POST" }),
				),
			);
			assert.equal(data.ok, true, JSON.stringify(data));
			assert.equal(midway, REV.old, "read while the stream ran: the old save");
			assert.equal(me.has("phi-fresh-s"), true);
			await checkAfter(me, hostB, "r40", clock, before, TOKEN);
		} finally {
			flowTeardown();
		}
	});
});

test("bind by token: after /api/bind/token on one function, the page and the card on another are bound at once", async () => {
	await withClock(async (clock) => {
		const { hostA, hostB } = flowSetup("t41");
		try {
			const before = await warm(hostB, "t41", TOKEN);
			assert.equal(before.rev, "not_bound");
			await hostB.db.get("phi:manualSave:t41");
			const me = browser();
			let midway = "";
			duringDownload = async () => {
				const got = await me.request(() => loadBound(hostB, "t41"));
				midway = "error" in got ? got.error : saveRevision(got.save);
			};
			clock.now += 1_000;
			g.__phiDataHost = Promise.resolve(hostA);
			const data = await me.post(() =>
				bindToken(
					new Request("http://localhost/api/bind/token", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ token: TOKEN }),
					}),
				),
			);
			assert.equal(data.status, "bound", JSON.stringify(data));
			assert.equal(midway, "not_bound", "read while the stream ran: unbound");
			await checkAfter(me, hostB, "t41", clock, before, TOKEN);
		} finally {
			flowTeardown();
		}
	});
});

test("QR bind finish: after the /api/bind/poll that finishes a QR bind, the page and the card on another function are bound at once", async () => {
	await withClock(async (clock) => {
		const { a, hostA, hostB } = flowSetup("q42");
		try {
			qrToken = TOKEN;
			await a.db.set(
				"phi:webQr:q42",
				JSON.stringify({ deviceId: "d", data: {}, global: false }),
				300_000,
			);
			const before = await warm(hostB, "q42", TOKEN);
			assert.equal(before.rev, "not_bound");
			const me = browser();
			let midway = "";
			duringDownload = async () => {
				const got = await me.request(() => loadBound(hostB, "q42"));
				midway = "error" in got ? got.error : saveRevision(got.save);
			};
			clock.now += 1_000;
			g.__phiDataHost = Promise.resolve(hostA);
			const data = await me.post(() => bindPoll());
			assert.equal(data.status, "bound", JSON.stringify(data));
			assert.equal(midway, "not_bound", "read while the stream ran: unbound");
			await checkAfter(me, hostB, "q42", clock, before, TOKEN);
		} finally {
			flowTeardown();
		}
	});
});
