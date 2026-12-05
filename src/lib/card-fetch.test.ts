import assert from "node:assert/strict";
import test from "node:test";
import {
	clearCardBlobs,
	loadCardBlob,
	peekCardBlob,
	resetCardFetchCacheForTest,
} from "./card-fetch";
import { CARD_STATS_HEADER, encodeCardStats } from "./card-stats";

test("loadCardBlob reuses an in-flight fetch for the same src", async () => {
	resetCardFetchCacheForTest();
	let calls = 0;
	const orig = globalThis.fetch;
	globalThis.fetch = (async () => {
		calls += 1;
		await new Promise((r) => setTimeout(r, 20));
		return new Response(new Uint8Array([1, 2, 3]), {
			headers: {
				"content-type": "image/jpeg",
				[CARD_STATS_HEADER]: encodeCardStats({
					cache: "miss",
					cacheMs: 5,
					totalMs: 40,
				}),
			},
		});
	}) as typeof fetch;
	try {
		const [a, b] = await Promise.all([
			loadCardBlob("/api/card/b30?_=1"),
			loadCardBlob("/api/card/b30?_=1"),
		]);
		assert.equal(calls, 1);
		assert.equal(a.url, b.url);
		assert.equal(a.stats?.cache, "miss");
		assert.equal(peekCardBlob("/api/card/b30?_=1")?.stats?.cache, "miss");
	} finally {
		globalThis.fetch = orig;
		resetCardFetchCacheForTest();
	}
});

test("loadCardBlob reuses a just-finished blob instead of refetching", async () => {
	resetCardFetchCacheForTest();
	let calls = 0;
	const orig = globalThis.fetch;
	globalThis.fetch = (async () => {
		calls += 1;
		return new Response(new Uint8Array([9]), {
			headers: { "content-type": "image/jpeg" },
		});
	}) as typeof fetch;
	try {
		const first = await loadCardBlob("/api/card/b30?_=2");
		const second = await loadCardBlob("/api/card/b30?_=2");
		assert.equal(calls, 1);
		assert.equal(first.url, second.url);
	} finally {
		globalThis.fetch = orig;
		resetCardFetchCacheForTest();
	}
});

test("a card older than the reuse window is fetched again", async () => {
	resetCardFetchCacheForTest();
	let calls = 0;
	const orig = globalThis.fetch;
	const origNow = Date.now;
	let clock = 50_000_000;
	Date.now = () => clock;
	globalThis.fetch = (async () => {
		calls += 1;
		return new Response(new Uint8Array([4]), {
			headers: { "content-type": "image/jpeg" },
		});
	}) as typeof fetch;
	try {
		await loadCardBlob("/api/card/b30?_=old");
		clock += 2_501;
		await loadCardBlob("/api/card/b30?_=old");
		assert.equal(calls, 2);
	} finally {
		globalThis.fetch = orig;
		Date.now = origNow;
		resetCardFetchCacheForTest();
	}
});

test("a private card's not_bound is reported at once, without a retry", async () => {
	resetCardFetchCacheForTest();
	let calls = 0;
	const orig = globalThis.fetch;
	globalThis.fetch = (async () => {
		calls += 1;
		return new Response(
			JSON.stringify({ error: "unbound", code: "not_bound" }),
			{
				status: 409,
				headers: { "content-type": "application/json" },
			},
		);
	}) as typeof fetch;
	try {
		await assert.rejects(
			() => loadCardBlob("/api/card/b30?_=retry"),
			(err: unknown) =>
				err instanceof Error &&
				err.name === "http" &&
				(err as Error & { code?: string }).code === "not_bound",
		);
		assert.equal(calls, 1);
	} finally {
		globalThis.fetch = orig;
		resetCardFetchCacheForTest();
	}
});

test("a streamed no_save is reported at once, without a retry", async () => {
	resetCardFetchCacheForTest();
	const { paintStream } = await import("@/server/card-stream");
	let calls = 0;
	const orig = globalThis.fetch;
	globalThis.fetch = (async () => {
		calls += 1;
		const s = paintStream();
		const res = s.response();
		s.fail({ error: "no save", code: "no_save" });
		return res;
	}) as typeof fetch;
	try {
		await assert.rejects(
			() => loadCardBlob("/api/card/b30?_=stream-fail"),
			(err: unknown) =>
				err instanceof Error &&
				err.name === "http" &&
				(err as Error & { code?: string }).code === "no_save",
		);
		assert.equal(calls, 1);
	} finally {
		globalThis.fetch = orig;
		resetCardFetchCacheForTest();
	}
});

test("public card not_bound does not retry", async () => {
	resetCardFetchCacheForTest();
	let calls = 0;
	const orig = globalThis.fetch;
	globalThis.fetch = (async () => {
		calls += 1;
		return new Response(
			JSON.stringify({ error: "unbound", code: "not_bound" }),
			{
				status: 409,
				headers: { "content-type": "application/json" },
			},
		);
	}) as typeof fetch;
	try {
		await assert.rejects(
			() => loadCardBlob("/api/public/abc/card/b30?_=retry"),
			(err: unknown) => err instanceof Error && err.name === "http",
		);
		assert.equal(calls, 1);
	} finally {
		globalThis.fetch = orig;
		resetCardFetchCacheForTest();
	}
});

test("clearCardBlobs drops a finished card so the next load refetches", async () => {
	resetCardFetchCacheForTest();
	let calls = 0;
	const orig = globalThis.fetch;
	globalThis.fetch = (async () => {
		calls += 1;
		return new Response(new Uint8Array([9]), {
			headers: { "content-type": "image/jpeg" },
		});
	}) as typeof fetch;
	try {
		await loadCardBlob("/api/card/b30");
		clearCardBlobs();
		await loadCardBlob("/api/card/b30");
		assert.equal(calls, 2);
	} finally {
		globalThis.fetch = orig;
		resetCardFetchCacheForTest();
	}
});

test("card fetches revalidate with the browser cache instead of bypassing it", async () => {
	resetCardFetchCacheForTest();
	const seen: RequestCache[] = [];
	const orig = globalThis.fetch;
	globalThis.fetch = (async (_src: string, init?: RequestInit) => {
		seen.push(init?.cache ?? "default");
		return new Response(new Uint8Array([7]), {
			headers: {
				"content-type": "image/jpeg",
				[CARD_STATS_HEADER]: encodeCardStats({
					cache: "hit",
					revalidated: true,
					prepMs: 40,
					cacheMs: 0,
					totalMs: 42,
				}),
			},
		});
	}) as typeof fetch;
	try {
		const blob = await loadCardBlob("/api/card/b30?_=revalidate");
		assert.deepEqual(seen, ["no-cache"]);
		assert.equal(blob.stats?.revalidated, true);
		assert.equal(blob.stats?.prepMs, 40);
		assert.ok((blob.stats?.waitMs ?? -1) >= 0);
	} finally {
		globalThis.fetch = orig;
		resetCardFetchCacheForTest();
	}
});

test("right after a save change cards are fetched with reload, then revalidated again", async () => {
	resetCardFetchCacheForTest();
	const seen: RequestCache[] = [];
	const orig = globalThis.fetch;
	const origNow = Date.now;
	let clock = 90_000_000;
	Date.now = () => clock;
	globalThis.fetch = (async (_src: string, init?: RequestInit) => {
		seen.push(init?.cache ?? "default");
		return new Response(new Uint8Array([1]), {
			headers: { "content-type": "image/jpeg" },
		});
	}) as typeof fetch;
	try {
		clearCardBlobs({ fresh: true });
		await loadCardBlob("/api/card/b30?_=fresh");
		clearCardBlobs();
		await loadCardBlob("/api/card/b30?_=fresh");
		clock += 15_001;
		clearCardBlobs();
		await loadCardBlob("/api/card/b30?_=fresh");
		assert.deepEqual(seen, ["reload", "reload", "no-cache"]);
	} finally {
		globalThis.fetch = orig;
		Date.now = origNow;
		resetCardFetchCacheForTest();
	}
});

test("a streamed paint tells every caller its phases and ends with the image and its stats", async () => {
	resetCardFetchCacheForTest();
	const { paintStream } = await import("@/server/card-stream");
	const { CARD_PROGRESS_HEADER } = await import("./card-progress");
	const orig = globalThis.fetch;
	const sent: Array<string | null> = [];
	let release: (() => void) | undefined;
	globalThis.fetch = (async (_src: string, init?: RequestInit) => {
		sent.push(new Headers(init?.headers).get(CARD_PROGRESS_HEADER));
		const s = paintStream();
		const res = s.response();
		s.phase("phib19");
		release = () => {
			s.phase("render");
			s.done({
				bytes: new Uint8Array([7, 10, 7]),
				stats: {
					cache: "miss",
					cacheMs: 1,
					totalMs: 3000,
					extMs: 2500,
					missing: ["peers"],
				},
			});
		};
		return res;
	}) as typeof fetch;
	try {
		const first: string[] = [];
		const second: string[] = [];
		const a = loadCardBlob("/api/card/b30?_=s", (p) => first.push(p));
		await new Promise((r) => setTimeout(r, 5));
		const b = loadCardBlob("/api/card/b30?_=s", (p) => second.push(p));
		release?.();
		const [out] = await Promise.all([a, b]);
		assert.deepEqual(sent, ["1"]);
		assert.deepEqual(first, ["phib19", "render"]);
		assert.deepEqual(second, ["phib19", "render"]);
		assert.equal(out.stats?.extMs, 2500);
		assert.deepEqual(out.stats?.missing, ["peers"]);
		assert.ok(out.url.startsWith("blob:"));
	} finally {
		globalThis.fetch = orig;
		resetCardFetchCacheForTest();
	}
});

test("public cards never ask for a progress stream", async () => {
	resetCardFetchCacheForTest();
	const { CARD_PROGRESS_HEADER } = await import("./card-progress");
	const orig = globalThis.fetch;
	let header: string | null = "unset";
	globalThis.fetch = (async (_src: string, init?: RequestInit) => {
		header = new Headers(init?.headers).get(CARD_PROGRESS_HEADER);
		return new Response(new Uint8Array([1]), {
			headers: { "content-type": "image/jpeg" },
		});
	}) as typeof fetch;
	try {
		await loadCardBlob("/api/public/abc/card/b30?_=p");
		assert.equal(header, null);
	} finally {
		globalThis.fetch = orig;
		resetCardFetchCacheForTest();
	}
});

test("private cards send x-phi-direct, follow done.url to the Worker, and retry once on Worker 404", async () => {
	resetCardFetchCacheForTest();
	const { paintStream } = await import("@/server/card-stream");
	const { CARD_DIRECT_HEADER } = await import("./card-progress");
	const orig = globalThis.fetch;
	const calls: { url: string; direct: string | null; cache?: RequestCache }[] =
		[];
	let workerAttempt = 0;
	globalThis.fetch = (async (
		input: string | URL | Request,
		init?: RequestInit,
	) => {
		const url = String(input);
		calls.push({
			url,
			direct: new Headers(init?.headers).get(CARD_DIRECT_HEADER),
			cache: init?.cache,
		});
		if (url.startsWith("/api/card/")) {
			const s = paintStream();
			const res = s.response();
			s.done({
				url: "https://cards.phibot.dev/c/tok",
				etag: "e1",
				mime: "image/webp",
				stats: { cache: "hit", store: "r2", cacheMs: 12, totalMs: 20 },
			});
			return res;
		}
		workerAttempt += 1;
		if (workerAttempt === 1) return new Response("not found", { status: 404 });
		return new Response(new Uint8Array([5, 6, 7]), {
			headers: { "content-type": "image/webp" },
		});
	}) as typeof fetch;
	try {
		const out = await loadCardBlob("/api/card/b30?_=worker");
		assert.ok(out.url.startsWith("blob:"));
		assert.equal(out.stats?.store, "r2");
		assert.equal(calls.length, 4);
		assert.equal(calls[0]?.direct, "1");
		assert.equal(calls[0]?.cache, "no-cache");
		assert.equal(calls[1]?.url, "https://cards.phibot.dev/c/tok");
		assert.equal(calls[2]?.cache, "reload");
		assert.equal(calls[3]?.url, "https://cards.phibot.dev/c/tok");
	} finally {
		globalThis.fetch = orig;
		resetCardFetchCacheForTest();
	}
});

test("CacheStorage remembers streamed ETag and serves cached bytes on 304 without downloading again", async () => {
	resetCardFetchCacheForTest();
	const { paintStream } = await import("@/server/card-stream");
	const origFetch = globalThis.fetch;
	const origCaches = globalThis.caches;
	const store = new Map<string, Response>();
	const fakeCache = {
		match: async (k: string) => store.get(k)?.clone(),
		put: async (k: string, v: Response) => {
			store.set(k, v.clone());
		},
		keys: async () => [...store.keys()].map((url) => ({ url })),
		delete: async (k: string | { url: string }) =>
			store.delete(typeof k === "string" ? k : k.url),
	};
	(globalThis as Record<string, unknown>).caches = {
		open: async () => fakeCache,
		delete: async () => {
			store.clear();
			return true;
		},
	};
	const sentIfNoneMatch: Array<string | null> = [];
	globalThis.fetch = (async (
		_input: string | URL | Request,
		init?: RequestInit,
	) => {
		const inm = new Headers(init?.headers).get("if-none-match");
		sentIfNoneMatch.push(inm);
		if (inm === '"fresh-etag"') {
			return new Response(null, {
				status: 304,
				headers: {
					etag: '"fresh-etag"',
					[CARD_STATS_HEADER]: encodeCardStats({
						cache: "hit",
						revalidated: true,
						cacheMs: 0,
						totalMs: 15,
					}),
				},
			});
		}
		const s = paintStream();
		const res = s.response();
		s.done({
			bytes: new Uint8Array([1, 2, 3, 4]),
			etag: "fresh-etag",
			mime: "image/webp",
			stats: { cache: "miss", cacheMs: 1, totalMs: 500 },
		});
		return res;
	}) as typeof fetch;
	try {
		const first = await loadCardBlob("/api/card/b30?_=cs");
		assert.equal(first.stats?.cache, "miss");
		await new Promise((r) => setTimeout(r, 15));
		clearCardBlobs();
		const second = await loadCardBlob("/api/card/b30?_=cs");
		assert.equal(second.stats?.revalidated, true);
		assert.deepEqual(sentIfNoneMatch, [null, '"fresh-etag"']);
		clearCardBlobs({ fresh: true });
		await new Promise((r) => setTimeout(r, 15));
		assert.equal(store.size, 0);
	} finally {
		globalThis.fetch = origFetch;
		(globalThis as Record<string, unknown>).caches = origCaches;
		resetCardFetchCacheForTest();
	}
});

test("Phira card fetches use progress/direct headers, CacheStorage, and report 304 browser cache hits even without x-phi-stats", async () => {
	resetCardFetchCacheForTest();
	const { paintStream } = await import("@/server/card-stream");
	const { CARD_DIRECT_HEADER, CARD_PROGRESS_HEADER } = await import(
		"./card-progress"
	);
	const { cardSource } = await import("./card-stats");
	const origFetch = globalThis.fetch;
	const origCaches = globalThis.caches;
	const store = new Map<string, Response>();
	const fakeCache = {
		match: async (k: string) => store.get(k)?.clone(),
		put: async (k: string, v: Response) => {
			store.set(k, v.clone());
		},
		keys: async () => [...store.keys()].map((url) => ({ url })),
		delete: async (k: string | { url: string }) =>
			store.delete(typeof k === "string" ? k : k.url),
	};
	(globalThis as Record<string, unknown>).caches = {
		open: async () => fakeCache,
		delete: async () => {
			store.clear();
			return true;
		},
	};
	const seen: Array<{
		progress: string | null;
		direct: string | null;
		inm: string | null;
	}> = [];
	globalThis.fetch = (async (
		_input: string | URL | Request,
		init?: RequestInit,
	) => {
		const h = new Headers(init?.headers);
		seen.push({
			progress: h.get(CARD_PROGRESS_HEADER),
			direct: h.get(CARD_DIRECT_HEADER),
			inm: h.get("if-none-match"),
		});
		if (h.get("if-none-match") === '"phira-etag"') {
			return new Response(null, {
				status: 304,
				headers: { etag: '"phira-etag"' },
			});
		}
		const s = paintStream();
		const res = s.response();
		s.done({
			bytes: new Uint8Array([9, 8, 7]),
			etag: "phira-etag",
			mime: "image/webp",
			stats: { cache: "miss", cacheMs: 2, totalMs: 420 },
		});
		return res;
	}) as typeof fetch;
	try {
		const first = await loadCardBlob("/api/phira/card/b30?locale=zh");
		assert.equal(first.stats?.cache, "miss");
		assert.equal(cardSource(first.stats!), "render");
		await new Promise((r) => setTimeout(r, 15));
		clearCardBlobs();
		const second = await loadCardBlob("/api/phira/card/b30?locale=zh");
		assert.equal(second.stats?.cache, "hit");
		assert.equal(second.stats?.revalidated, true);
		assert.equal(cardSource(second.stats!), "browser");
		assert.deepEqual(seen, [
			{ progress: "1", direct: "1", inm: null },
			{ progress: "1", direct: "1", inm: '"phira-etag"' },
		]);
	} finally {
		globalThis.fetch = origFetch;
		(globalThis as Record<string, unknown>).caches = origCaches;
		resetCardFetchCacheForTest();
	}
});

test("redirected card responses without x-phi-stats report R2 cache hit instead of render miss", async () => {
	resetCardFetchCacheForTest();
	const { cardSource } = await import("./card-stats");
	const origFetch = globalThis.fetch;
	globalThis.fetch = (async () => {
		const res = new Response(new Uint8Array([1, 2, 3]), {
			headers: { "content-type": "image/webp" },
		});
		Object.defineProperty(res, "redirected", { value: true });
		return res;
	}) as typeof fetch;
	try {
		const out = await loadCardBlob("/api/public/abc/card/b30?locale=en");
		assert.equal(out.stats?.cache, "hit");
		assert.equal(out.stats?.store, "r2");
		assert.equal(cardSource(out.stats!), "r2");
	} finally {
		globalThis.fetch = origFetch;
		resetCardFetchCacheForTest();
	}
});

test("Phira community card fetches use progress/direct headers, CacheStorage, and 304 revalidation", async () => {
	resetCardFetchCacheForTest();
	const { paintStream } = await import("@/server/card-stream");
	const { CARD_DIRECT_HEADER, CARD_PROGRESS_HEADER } = await import(
		"./card-progress"
	);
	const { cardSource } = await import("./card-stats");
	const origFetch = globalThis.fetch;
	const origCaches = globalThis.caches;
	const store = new Map<string, Response>();
	const fakeCache = {
		match: async (k: string) => store.get(k)?.clone(),
		put: async (k: string, v: Response) => {
			store.set(k, v.clone());
		},
		keys: async () => [...store.keys()].map((url) => ({ url })),
		delete: async (k: string | { url: string }) =>
			store.delete(typeof k === "string" ? k : k.url),
	};
	(globalThis as Record<string, unknown>).caches = {
		open: async () => fakeCache,
		delete: async () => {
			store.clear();
			return true;
		},
	};
	const seen: Array<{
		progress: string | null;
		direct: string | null;
		inm: string | null;
	}> = [];
	globalThis.fetch = (async (
		_input: string | URL | Request,
		init?: RequestInit,
	) => {
		const h = new Headers(init?.headers);
		seen.push({
			progress: h.get(CARD_PROGRESS_HEADER),
			direct: h.get(CARD_DIRECT_HEADER),
			inm: h.get("if-none-match"),
		});
		if (h.get("if-none-match") === '"comm-etag"') {
			return new Response(null, {
				status: 304,
				headers: { etag: '"comm-etag"' },
			});
		}
		const s = paintStream();
		const res = s.response();
		s.done({
			bytes: new Uint8Array([4, 5, 6]),
			etag: "comm-etag",
			mime: "image/webp",
			stats: { cache: "miss", cacheMs: 2, totalMs: 300 },
		});
		return res;
	}) as typeof fetch;
	try {
		const first = await loadCardBlob("/api/phira-community/card/b30?locale=zh");
		assert.equal(first.stats?.cache, "miss");
		await new Promise((r) => setTimeout(r, 15));
		clearCardBlobs();
		const second = await loadCardBlob(
			"/api/phira-community/card/b30?locale=zh",
		);
		assert.equal(second.stats?.cache, "hit");
		assert.equal(second.stats?.revalidated, true);
		assert.equal(cardSource(second.stats!), "browser");
		assert.deepEqual(seen, [
			{ progress: "1", direct: "1", inm: null },
			{ progress: "1", direct: "1", inm: '"comm-etag"' },
		]);
	} finally {
		globalThis.fetch = origFetch;
		(globalThis as Record<string, unknown>).caches = origCaches;
		resetCardFetchCacheForTest();
	}
});
