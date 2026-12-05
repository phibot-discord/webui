"use client";

import { useRef, useState } from "react";
import type { CheckBucket } from "@/lib/status";
import { uptimeBand, uptimeHeight } from "@/lib/status-chart";
import { ChartScrub } from "./ChartScrub";
import { useWidth } from "./useWidth";

export function UptimeBars({
	label,
	buckets,
	formatTime,
	formatPct,
	formatMs,
	checksLabel,
	noData,
}: {
	label: string;
	buckets: CheckBucket[];
	formatTime: (t: number) => string;
	formatPct: (v: number | null) => string;
	formatMs: (v: number | null) => string;
	checksLabel: string;
	noData: string;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const width = useWidth(ref);
	const [active, setActive] = useState<number | null>(null);
	const n = buckets.length;
	const cur = active == null ? null : buckets[active];
	const tipX =
		active == null || !n
			? 0
			: width > 0
				? Math.min(
						Math.max(((active + 0.5) / n) * width, 96),
						Math.max(96, width - 96),
					)
				: 0;
	const readout = (i: number) => {
		const b = buckets[i];
		if (!b) return "";
		const value =
			b.uptime == null
				? noData
				: `${formatPct(b.uptime)}, ${formatMs(b.latency)}, ${b.checks} ${checksLabel}`;
		return `${formatTime(b.t)}: ${value}`;
	};

	return (
		<div ref={ref} className="uptime" onPointerLeave={() => setActive(null)}>
			<ChartScrub
				label={label}
				count={n}
				active={active}
				setActive={setActive}
				readout={readout}
			/>
			<div className="uptime-bars" aria-hidden="true">
				{buckets.map((b, i) => (
					<span
						// biome-ignore lint/suspicious/noArrayIndexKey: fixed-slot uptime bar sequence
						key={i}
						className={`uptime-cell is-${uptimeBand(b.uptime)}${i === active ? " is-active" : ""}`}
						onPointerEnter={() => setActive(i)}
					>
						<span
							className="uptime-fill"
							style={{ height: `${uptimeHeight(b.uptime) * 100}%` }}
						/>
					</span>
				))}
			</div>
			<div className="uptime-axis" aria-hidden="true">
				<span>{formatTime(buckets[0]?.t ?? 0)}</span>
				<span>{formatTime(buckets.at(-1)?.t ?? 0)}</span>
			</div>
			{cur && active != null ? (
				<div
					className="chart-tip uptime-tip"
					style={{
						transform: `translate3d(calc(${tipX}px - 50%), 0, 0)`,
					}}
					aria-hidden="true"
				>
					<p className="chart-tip-time">{formatTime(cur.t)}</p>
					{cur.uptime == null ? (
						<p className="chart-tip-row">{noData}</p>
					) : (
						<>
							<p className="chart-tip-row">
								<strong>{formatPct(cur.uptime)}</strong>
								<span>
									{cur.checks} {checksLabel}
								</span>
							</p>
							<p className="chart-tip-row">
								<strong>{formatMs(cur.latency)}</strong>
							</p>
						</>
					)}
				</div>
			) : null}
		</div>
	);
}
