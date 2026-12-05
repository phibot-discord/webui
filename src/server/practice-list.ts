import {
	type PracticeItem,
	parsePracticeList,
	withoutPracticeItem,
	withPracticeItem,
	withPracticeItems,
} from "@/lib/practice-list";
import { kvKey } from "@/phi/lib/const";
import { getDataHost } from "./data-host";

export const PRACTICE_LIST = (userId: string) =>
	kvKey("webPracticeList", userId);

export async function getPracticeList(userId: string): Promise<PracticeItem[]> {
	const host = await getDataHost();
	return parsePracticeList(await host.db.get(PRACTICE_LIST(userId)));
}

async function write(userId: string, items: readonly PracticeItem[]) {
	const host = await getDataHost();
	if (items.length)
		await host.db.set(PRACTICE_LIST(userId), JSON.stringify({ v: 1, items }));
	else await host.db.del(PRACTICE_LIST(userId));
}

const practiceQueues = new Map<string, Promise<unknown>>();

function serializePractice<T>(
	userId: string,
	fn: () => Promise<T>,
): Promise<T> {
	const prev = practiceQueues.get(userId) ?? Promise.resolve();
	const run = prev.catch(() => undefined).then(fn);
	const tracked = run.finally(() => {
		if (practiceQueues.get(userId) === tracked) practiceQueues.delete(userId);
	});
	practiceQueues.set(userId, tracked);
	return run;
}

export function keepPracticeItem(
	userId: string,
	item: PracticeItem,
): Promise<"ok" | "full"> {
	return serializePractice(userId, async () => {
		const next = withPracticeItem(await getPracticeList(userId), item);
		if (next === "full") return "full";
		await write(userId, next);
		return "ok";
	});
}

export function keepPracticeItems(
	userId: string,
	incoming: readonly PracticeItem[],
): Promise<{ added: number; full: boolean }> {
	return serializePractice(userId, async () => {
		const res = withPracticeItems(await getPracticeList(userId), incoming);
		if (res.added > 0) await write(userId, res.items);
		return { added: res.added, full: res.full };
	});
}

export function dropPracticeItem(
	userId: string,
	id: string,
	rank: string,
): Promise<void> {
	return serializePractice(userId, async () => {
		const list = await getPracticeList(userId);
		const next = withoutPracticeItem(list, id, rank);
		if (next.length !== list.length) await write(userId, next);
	});
}

export function clearPracticeList(userId: string): Promise<void> {
	return serializePractice(userId, async () => {
		const host = await getDataHost();
		await host.db.del(PRACTICE_LIST(userId));
	});
}
