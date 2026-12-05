import { LEVEL, type LevelKind } from "@/phi/lib/const";

export type RawLevelEntry = {
	score: number;
	acc: number;
	fc: boolean;
};

export type RawRecordMap = Readonly<
	Record<string, readonly (RawLevelEntry | null | undefined)[]>
>;

export type BackupChangeKind = "gain" | "loss" | "added" | "removed";

export type BackupDiffChange = {
	id: string;
	song: string;
	rank: LevelKind;
	constant: number;
	kind: BackupChangeKind;
	currentAcc: number | null;
	backupAcc: number | null;
	currentScore: number | null;
	backupScore: number | null;
	currentFc: boolean;
	backupFc: boolean;
};

export type BackupDiff = {
	same: boolean;
	gains: number;
	losses: number;
	added: number;
	removed: number;
	fcDelta: number;
	apDelta: number;
	rksDelta: number | null;
	changes: BackupDiffChange[];
	totalChanges: number;
};

const AP_SCORE = 1_000_000;
const CHANGE_LIMIT = 60;
const ACC_EPS = 1e-4;

function isPlayed(
	entry: RawLevelEntry | null | undefined,
): entry is RawLevelEntry {
	return Boolean(entry && (entry.score > 0 || entry.acc > 0));
}

function sameEntry(a: RawLevelEntry, b: RawLevelEntry): boolean {
	return (
		a.score === b.score &&
		Math.abs(a.acc - b.acc) < ACC_EPS &&
		Boolean(a.fc) === Boolean(b.fc)
	);
}

function isBetter(backup: RawLevelEntry, current: RawLevelEntry): boolean {
	if (Math.abs(backup.acc - current.acc) >= ACC_EPS)
		return backup.acc > current.acc;
	if (backup.score !== current.score) return backup.score > current.score;
	return Boolean(backup.fc) && !current.fc;
}

export function diffBackupRecords(
	current: RawRecordMap,
	backup: RawRecordMap,
	metaOf: (id: string, rank: LevelKind) => { song: string; constant: number },
	rksDelta: number | null = null,
): BackupDiff {
	const ids = new Set([...Object.keys(current), ...Object.keys(backup)]);
	const changes: BackupDiffChange[] = [];
	let gains = 0;
	let losses = 0;
	let added = 0;
	let removed = 0;
	let fcDelta = 0;
	let apDelta = 0;

	for (const id of ids) {
		const curList = Object.hasOwn(current, id) ? (current[id] ?? []) : [];
		const bakList = Object.hasOwn(backup, id) ? (backup[id] ?? []) : [];
		for (let i = 0; i < LEVEL.length; i++) {
			const rank = LEVEL[i]!;
			const cur = curList[i];
			const bak = bakList[i];
			const curPlayed = isPlayed(cur);
			const bakPlayed = isPlayed(bak);
			if (!curPlayed && !bakPlayed) continue;
			if (curPlayed && bakPlayed && sameEntry(cur, bak)) continue;

			const curFc = curPlayed
				? Boolean(cur.fc || cur.score >= AP_SCORE)
				: false;
			const bakFc = bakPlayed
				? Boolean(bak.fc || bak.score >= AP_SCORE)
				: false;
			const curAp = curPlayed ? cur.score >= AP_SCORE : false;
			const bakAp = bakPlayed ? bak.score >= AP_SCORE : false;
			if (bakFc !== curFc) fcDelta += bakFc ? 1 : -1;
			if (bakAp !== curAp) apDelta += bakAp ? 1 : -1;

			let kind: BackupChangeKind;
			if (!curPlayed && bakPlayed) {
				kind = "added";
				added++;
			} else if (curPlayed && !bakPlayed) {
				kind = "removed";
				removed++;
			} else if (isBetter(bak!, cur!)) {
				kind = "gain";
				gains++;
			} else {
				kind = "loss";
				losses++;
			}

			const { song, constant } = metaOf(id, rank);
			changes.push({
				id,
				song,
				rank,
				constant,
				kind,
				currentAcc: curPlayed ? cur.acc : null,
				backupAcc: bakPlayed ? bak.acc : null,
				currentScore: curPlayed ? cur.score : null,
				backupScore: bakPlayed ? bak.score : null,
				currentFc: curFc,
				backupFc: bakFc,
			});
		}
	}

	const priority = (k: BackupChangeKind) =>
		k === "removed" ? 0 : k === "loss" ? 1 : k === "gain" ? 2 : 3;
	changes.sort((a, b) => {
		const pa = priority(a.kind);
		const pb = priority(b.kind);
		if (pa !== pb) return pa - pb;
		const da = Math.abs((b.backupAcc ?? 0) - (b.currentAcc ?? 0));
		const db = Math.abs((a.backupAcc ?? 0) - (a.currentAcc ?? 0));
		return da - db || b.constant - a.constant || (a.id < b.id ? -1 : 1);
	});

	const totalChanges = changes.length;
	return {
		same: totalChanges === 0,
		gains,
		losses,
		added,
		removed,
		fcDelta,
		apDelta,
		rksDelta,
		changes: changes.slice(0, CHANGE_LIMIT),
		totalChanges,
	};
}
