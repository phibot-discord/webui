import { displayPlayerId } from "@/lib/player-display";
import { isLevelKind } from "@/phi/lib/manual-score";
import type { SimBase, SimBaseRecord } from "@/phi/lib/simulation";
import {
	type Bound,
	type BoundErr,
	lastSyncedIso,
	loadBound,
	saveRevision,
} from "./bound";
import type { DataHost } from "./data-host";

export async function loadSimBase(
	host: DataHost,
	userId: string,
): Promise<{ base: SimBase; playerId: string } | BoundErr> {
	const got = await loadBound(host, userId);
	if ("error" in got) return got;
	return simBaseOf(got);
}

export function simBaseOf({ save }: Bound): {
	base: SimBase;
	playerId: string;
} {
	const records: SimBaseRecord[] = [];
	for (const r of save.getRecord()) {
		if (
			!isLevelKind(r.rank) ||
			!Number.isFinite(r.acc) ||
			!(r.difficulty > 0)
		) {
			continue;
		}
		records.push([r.id, r.rank, r.acc, r.difficulty, r.score]);
	}
	return {
		base: {
			rev: saveRevision(save),
			lastSynced: lastSyncedIso(save),
			records,
		},
		playerId: displayPlayerId(save.saveInfo.PlayerId),
	};
}
