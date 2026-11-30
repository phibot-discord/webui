import { CHART_LEVELS, type ChartLevel } from "@/lib/chart-catalog";

export type ManualOrder = "desc" | "asc";

export const MANUAL_ORDER_KEY = "phi.web.manualOrder";
export const DEFAULT_MANUAL_ORDER: ManualOrder = "desc";

export type OrderKey = {
	song: string;
	rank: ChartLevel;
	difficulty?: number;
};

export function parseManualOrder(
	raw: string | null | undefined,
): ManualOrder | undefined {
	return raw === "asc" || raw === "desc" ? raw : undefined;
}

export function orderByConstant<T>(
	items: readonly T[],
	keyOf: (item: T) => OrderKey,
	order: ManualOrder,
	locale: string,
): T[] {
	const collator = new Intl.Collator(locale);
	const sign = order === "desc" ? -1 : 1;
	const keyed = items.map((item) => ({ item, key: keyOf(item) }));
	keyed.sort((a, b) => {
		const x = a.key.difficulty;
		const y = b.key.difficulty;
		if (x == null || y == null) return Number(x == null) - Number(y == null);
		return (
			sign * (x - y) ||
			collator.compare(a.key.song, b.key.song) ||
			CHART_LEVELS.indexOf(a.key.rank) - CHART_LEVELS.indexOf(b.key.rank)
		);
	});
	return keyed.map(({ item }) => item);
}
