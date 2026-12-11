import { firstAfter, firstAtOrAfter } from "./base";
import { type CompiledChart, HOLD } from "./chart";

export function judgeTimes(chart: CompiledChart): Float64Array {
	const { time, end, kind } = chart.notes;
	const out = new Float64Array(time.length);
	for (let i = 0; i < out.length; i++) {
		out[i] = kind[i] === HOLD ? end[i]! : time[i]!;
	}
	return out.sort();
}

export function comboAt(
	judged: Float64Array,
	t: number,
	limit = Number.POSITIVE_INFINITY,
): number {
	return Math.min(firstAfter(judged, t), firstAtOrAfter(judged, limit));
}
