import { authed } from "@/server/authed";
import { freshBatch } from "@/server/fresh-cookie";
import { localizedErrorBody, localizedRetryAfter } from "@/server/i18n-http";
import { logger } from "@/server/logger";
import {
	type SyncProgress,
	syncPhiraCommunity,
} from "@/server/phira-community-bound";
import { clientIp, rateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

const enc = new TextEncoder();

export async function POST(request: Request) {
	return authed(async (userId) => {
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok) {
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		}

		const fresh = freshBatch();
		const stream = new ReadableStream<Uint8Array>({
			async start(controller) {
				const send = (payload: Record<string, unknown>) => {
					try {
						controller.enqueue(enc.encode(`${JSON.stringify(payload)}\n`));
					} catch {}
				};
				const sendFresh = () => {
					const line = fresh?.line();
					if (line) send(line);
				};
				try {
					const run = () =>
						syncPhiraCommunity(userId, {
							signal: request.signal,
							respectCooldown: true,
							onProgress: (p: SyncProgress) => {
								send({ type: "progress", ...p });
							},
						});
					const result = fresh ? await fresh.run(run) : await run();
					sendFresh();
					if ("error" in result) {
						const body = await localizedErrorBody(result).catch(() => ({
							error: result.error,
						}));
						send({
							type: "error",
							code: result.error,
							error: String(body.error),
						});
					} else {
						send({
							type: "done",
							lastSynced: result.snapshot.syncedAt,
							scannedCharts: result.snapshot.scannedCharts,
							totalOnlineCharts: result.snapshot.totalOnlineCharts,
							playedCount: Object.keys(result.snapshot.onlineRecords).length,
							partial: result.snapshot.partial === true,
						});
					}
				} catch (err) {
					logger.error("phira community sync stream failed", err);
					sendFresh();
					const body = await localizedErrorBody({
						error: "refresh_failed",
						status: 502,
					}).catch(() => ({ error: "refresh_failed" }));
					send({
						type: "error",
						code: "refresh_failed",
						error: String(body.error),
					});
				} finally {
					try {
						controller.close();
					} catch {}
				}
			},
		});

		return new Response(stream, {
			headers: {
				"Content-Type": "application/x-ndjson; charset=utf-8",
				"Cache-Control": "no-store",
				"X-Content-Type-Options": "nosniff",
			},
		});
	}, request);
}
