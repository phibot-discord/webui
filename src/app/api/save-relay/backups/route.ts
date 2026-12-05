import { authed } from "@/server/authed";
import { refreshSave } from "@/server/bound";
import { jsonError, privateJson } from "@/server/http";
import { localizedRetryAfter } from "@/server/i18n-http";
import { logger } from "@/server/logger";
import { clientIp, rateLimit } from "@/server/rate-limit";
import {
	type BackupAction,
	changeBackups,
	phibotSaveBound,
} from "@/server/save-relay";
import { relayRefused } from "@/server/save-relay-http";

export const maxDuration = 60;

const ACTIONS: readonly BackupAction[] = [
	"restore",
	"pin",
	"unpin",
	"delete",
	"keep",
];
const FILE_ID = /^[0-9a-f]{24}$/;

export async function POST(request: Request) {
	return authed(async (userId) => {
		const no = relayRefused(userId);
		if (no) return no;
		const limited = rateLimit({ userId, ip: clientIp(request.headers) });
		if (!limited.ok)
			return localizedRetryAfter(limited.retryAfter, "rate_limit");
		const body = (await request.json().catch(() => ({}))) as {
			action?: unknown;
			id?: unknown;
			keep?: unknown;
		};
		const action = ACTIONS.find((a) => a === body.action);
		const id = typeof body.id === "string" ? body.id : "";
		const keep = Number(body.keep);
		if (
			!action ||
			(action === "keep"
				? !Number.isInteger(keep) || keep < 1 || keep > 2
				: !FILE_ID.test(id))
		)
			return jsonError(400, "bad_request", "bad_request");
		const result = await changeBackups(
			userId,
			action,
			action === "keep" ? { keep } : { id },
		);
		if ("error" in result)
			return jsonError(result.status, result.error, result.error);
		let reread: boolean | null = null;
		if (
			action === "restore" &&
			result.changed &&
			(await phibotSaveBound(userId))
		) {
			const done = await refreshSave(userId).catch((err: unknown) => {
				logger.warn(
					`save re-read after a restore failed: ${err instanceof Error ? err.message : err}`,
				);
				return null;
			});
			reread = Boolean(done && "ok" in done);
		}
		return privateJson({ backups: result.backups, reread });
	}, request);
}
