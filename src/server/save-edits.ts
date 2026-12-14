import {
	keepBetterEdits,
	type ManualRecord,
	SAVE_EDITS_MAX,
	type SaveEdits,
	type SyncedRecord,
} from "@/phi/lib/manual-score";
import { liveSaveEdits, rawLookup, syncedRecords } from "@/phi/lib/save-edits";
import { patchSaveBlob } from "@/phi/lib/saves";
import { getDataHost } from "./data-host";
import { logger, withDiscordUid } from "./logger";
import { normalizeManualRecords } from "./manual";
import { ensureSongInfo } from "./song-info";

export type SaveEditsErr = {
	error:
		| "not_bound"
		| "banned"
		| "no_save"
		| "bad_request"
		| "too_many"
		| "unknown_chart";
	status: number;
	detail?: string;
};

export type SaveEditView = {
	synced: SyncedRecord[];
	edits: ManualRecord[];
};

async function boundToken(
	userId: string,
): Promise<{ token: string } | SaveEditsErr> {
	const host = await getDataHost();
	const token = await host.lib.getToken(host.rt, userId);
	if (!token) return { error: "not_bound", status: 409 };
	if (await host.rt.store.isSessionTokenBanned(token)) {
		return { error: "banned", status: 403 };
	}
	return { token };
}

export async function loadSaveEditView(
	userId: string,
): Promise<SaveEditView | SaveEditsErr> {
	return withDiscordUid(userId, async () => {
		const [bound] = await Promise.all([boundToken(userId), ensureSongInfo()]);
		if ("error" in bound) return bound;
		const host = await getDataHost();
		const save = await host.lib.loadSaveByToken(host.rt, host.db, bound.token);
		if (!save) return { error: "no_save", status: 409 };
		return {
			synced: syncedRecords(save),
			edits: liveSaveEdits(save).records,
		};
	});
}

export async function saveSaveEdits(
	userId: string,
	input: unknown,
): Promise<{ ok: true; count: number; dropped: number } | SaveEditsErr> {
	return withDiscordUid(userId, async () => {
		await ensureSongInfo();
		const records = normalizeManualRecords(input, SAVE_EDITS_MAX);
		if (!Array.isArray(records)) return records;
		const bound = await boundToken(userId);
		if ("error" in bound) return bound;
		const host = await getDataHost();
		let kept: ManualRecord[] = [];
		const blob = await patchSaveBlob(host.db, bound.token, (blob) => {
			kept = keepBetterEdits(records, rawLookup(blob.gameRecord));
			if (!kept.length) {
				if (blob.manualEdits === undefined) return false;
				delete blob.manualEdits;
				return true;
			}
			const next: SaveEdits = {
				v: 1,
				records: kept,
				updatedAt: new Date().toISOString(),
			};
			blob.manualEdits = next;
			return true;
		});
		if (!blob) return { error: "no_save", status: 409 };
		const dropped = records.length - kept.length;
		logger.info(`save edits kept ${kept.length} dropped ${dropped}`);
		return { ok: true, count: kept.length, dropped };
	});
}

export async function clearSaveEdits(
	userId: string,
): Promise<{ ok: true; had: boolean } | SaveEditsErr> {
	return withDiscordUid(userId, async () => {
		const bound = await boundToken(userId);
		if ("error" in bound) return bound;
		const host = await getDataHost();
		let had = false;
		const blob = await patchSaveBlob(host.db, bound.token, (blob) => {
			had = blob.manualEdits !== undefined;
			if (!had) return false;
			delete blob.manualEdits;
			return true;
		});
		if (!blob) return { error: "no_save", status: 409 };
		return { ok: true, had };
	});
}
