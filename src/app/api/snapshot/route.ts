import { isLocale, negotiateLocale } from "@/i18n/config";
import { cookieLocale } from "@/i18n/server";
import { inGameSongs } from "@/lib/chart-catalog";
import { reviewYear } from "@/lib/review-window";
import { loadTagVotes } from "@/phi/lib/chart-tag-votes";
import { saveSourceOf } from "@/phi/lib/cloud-sync";
import { loadSaveHistory } from "@/phi/lib/history";
import { TtlLru } from "@/phi/lib/lru";
import { authed } from "@/server/authed";
import { loadBound, saveRevision } from "@/server/bound";
import {
	cardEtag,
	isRawCardStored,
	snapshotR2Key,
	storeRawCard,
} from "@/server/cache";
import { cardBadge } from "@/server/card-badge";
import { cardLink } from "@/server/card-store";
import { chartCatalog } from "@/server/charts";
import { getHost } from "@/server/host";
import { etagMatches } from "@/server/http";
import { localizedError, localizedRetryAfter } from "@/server/i18n-http";
import { logger } from "@/server/logger";
import { cardLinksReady } from "@/server/r2-base";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { SharedInflight } from "@/server/render-lock";
import { reviewPhaseNow } from "@/server/review";
import type { RenderEncoding } from "@/server/sdk";
import {
	achievementsSnap,
	isSnapView,
	progressSnap,
	snapLevel,
	suitsSnap,
	targetsSnap,
	typeSnap,
	wrappedSnap,
} from "@/server/snapshot";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PAINT_MS = 30_000;
const SNAP_CACHE_TTL_MS = 60_000;
const SNAP_CACHE_MAX_BYTES = 8 * 1024 * 1024;
const SNAP_ENCODING = {
	format: "webp",
	quality: 92,
	effort: 1,
} as const satisfies RenderEncoding;
const SNAP_LINK_CACHE = "private, max-age=3600";

type CachedSnap = {
	bytes: Buffer;
	mime: string;
	ext: string;
	name: string;
};

const snapCache = new TtlLru<CachedSnap>(16);
const snapInflight = new SharedInflight<CachedSnap | null>();

export async function GET(request: Request) {
	return authed(async (userId) => {
		const url = new URL(request.url);
		const view = url.searchParams.get("view");
		if (!isSnapView(view)) return localizedError(404, "unknown_card");
		const level = snapLevel(url.searchParams.get("level"));
		if (view === "suits" && level === null)
			return localizedError(404, "unknown_card");
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		if (view === "review" && reviewPhaseNow() === "soon")
			return localizedError(404, "unknown_card");
		const raw = url.searchParams.get("lang");
		const locale = isLocale(raw)
			? raw
			: (cookieLocale(request.headers) ??
				negotiateLocale(undefined, request.headers.get("accept-language")));
		const host = await getHost();
		const [bound, catalog] = await Promise.all([
			loadBound(host, userId, { memo: true }),
			chartCatalog(),
		]);
		if ("error" in bound) return localizedError(bound.status, bound.error);
		const day = new Date().toISOString().slice(0, 10);
		const year =
			view === "review" ? String(reviewYear(url.searchParams.get("year"))) : "";
		const download = url.searchParams.get("download") === "1";
		const snapName =
			view === "suits" && level !== null ? `suits-${level}` : view;
		const etag = cardEtag([
			"snap",
			userId,
			saveRevision(bound.save),
			view,
			String(level ?? ""),
			locale,
			year,
			saveSourceOf(bound.token) === "phibot" ? "1" : "0",
			bound.manual ? "1" : "0",
			day,
			`${SNAP_ENCODING.format}${SNAP_ENCODING.quality}`,
		]);
		if (!download && etagMatches(request.headers.get("if-none-match"), etag)) {
			return new Response(null, {
				status: 304,
				headers: {
					ETag: `"${etag}"`,
					"Cache-Control": "private, no-cache",
				},
			});
		}
		if (view === "type" && (bound.manual || !bound.token)) {
			return localizedError(404, "unknown_card");
		}
		const directReady = cardLinksReady();
		const r2Key = snapshotR2Key(userId, etag, "webp");
		const redirectToCard = (name: string, ext: string) => {
			const link = cardLink(r2Key, {
				cacheControl: SNAP_LINK_CACHE,
				filename: download ? `phibot-${name}-${day}.${ext}` : undefined,
			});
			if (!link) return undefined;
			return new Response(null, {
				status: 302,
				headers: {
					Location: link,
					"Cache-Control": "private, no-store",
					Vary: "Cookie",
				},
			});
		};
		if (directReady && (await isRawCardStored(r2Key)) === "stored") {
			const res = redirectToCard(snapName, "webp");
			if (res) return res;
		}
		const list = inGameSongs(catalog.list);
		const history = () => loadSaveHistory(host.rt, host.db, bound.token);
		const draw = async () => {
			switch (view) {
				case "progress":
					return progressSnap(bound.save, list, locale);
				case "targets":
					return targetsSnap(bound.save, list, locale);
				case "type":
					return bound.manual || !bound.token
						? null
						: typeSnap(bound.save, await history(), list, locale);
				case "suits":
					return suitsSnap(
						bound.save,
						list,
						await loadTagVotes().catch(() => undefined),
						locale,
						level ?? undefined,
						async () =>
							bound.token
								? (await history().catch(() => undefined))?.scoreHistory
								: undefined,
					);
				case "achievements":
					return achievementsSnap(bound.save, list, locale);
				default:
					return wrappedSnap(
						bound.save,
						await history(),
						list,
						locale,
						reviewYear(url.searchParams.get("year")),
						bound.manual === true,
					);
			}
		};
		try {
			let rendered = snapCache.get(etag);
			if (!rendered) {
				const { value } = await snapInflight.run(
					etag,
					request.signal,
					async (sharedSignal) => {
						const snap = await draw();
						if (!snap) return null;
						const img = await host.render(snap.id, snap.data, {
							height: snap.height,
							encoding: SNAP_ENCODING,
							badge: cardBadge(bound.token, bound.save, locale),
							signal: AbortSignal.any([
								sharedSignal,
								AbortSignal.timeout(PAINT_MS),
							]),
						});
						const name =
							"level" in snap.data ? `${view}-${snap.data.level}` : view;
						const built: CachedSnap = {
							bytes: img.bytes,
							mime: img.mime,
							ext: img.ext,
							name,
						};
						if (built.bytes.byteLength <= SNAP_CACHE_MAX_BYTES) {
							snapCache.set(etag, built, SNAP_CACHE_TTL_MS);
						}
						return built;
					},
				);
				rendered = value ?? undefined;
			}
			if (!rendered) return localizedError(404, "unknown_card");
			if (
				directReady &&
				(rendered.ext === "webp" || rendered.ext === "jpg") &&
				(await storeRawCard(r2Key, rendered.bytes, rendered.mime))
			) {
				const res = redirectToCard(rendered.name, rendered.ext);
				if (res) return res;
			}
			return new Response(new Uint8Array(rendered.bytes), {
				headers: {
					"Content-Type": rendered.mime,
					"Content-Length": String(rendered.bytes.byteLength),
					ETag: `"${etag}"`,
					"Cache-Control": "private, no-cache",
					"Content-Disposition": `${download ? "attachment" : "inline"}; filename="phibot-${rendered.name}-${day}.${rendered.ext}"`,
				},
			});
		} catch (err) {
			logger.warn(
				`snapshot ${view}: ${err instanceof Error ? err.message : err}`,
			);
			return localizedError(503, "render_failed");
		}
	});
}
