"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowsClockwise, WarningCircle } from "@/components/icons";
import { useI18n } from "@/i18n/provider";
import { persistCardReload } from "@/lib/save-refresh";
import { keepFreshPointers } from "@/lib/tap-wait";
import { fill } from "@/phi/lib/card-i18n";

type ProgressEvent =
	| {
			type: "progress";
			phase: "catalog" | "scanning" | "charts" | "done";
			scanned: number;
			total: number;
			found: number;
	  }
	| {
			type: "done";
			lastSynced: string;
			scannedCharts: number;
			totalOnlineCharts: number;
			playedCount: number;
			partial?: boolean;
	  }
	| {
			type: "error";
			code?: string;
			error?: string;
	  }
	| {
			type?: undefined;
			fresh: string;
	  };

export function CommunitySyncGate({
	onlineChartCount,
}: {
	onlineChartCount: number;
}) {
	const { m } = useI18n();
	const t = m.phiraCommunity;
	const router = useRouter();
	const [phase, setPhase] = useState<"catalog" | "scanning" | "charts">(
		"catalog",
	);
	const [scanned, setScanned] = useState(0);
	const [total, setTotal] = useState(onlineChartCount);
	const [found, setFound] = useState(0);
	const [error, setError] = useState<string>();
	const [attempt, setAttempt] = useState(0);
	const running = useRef(false);

	const runSync = useCallback(
		async (signal: AbortSignal) => {
			if (running.current) return;
			running.current = true;
			setError(undefined);
			setPhase("catalog");
			setScanned(0);
			setFound(0);
			try {
				const res = await fetch("/api/phira-community/sync", {
					method: "POST",
					signal,
				});
				if (!res.ok) {
					const body = (await res.json().catch(() => ({}))) as {
						error?: string;
					};
					setError(body.error || t.syncFailed);
					return;
				}
				const reader = res.body?.getReader();
				if (!reader) {
					setError(t.syncFailed);
					return;
				}
				const decoder = new TextDecoder();
				let buf = "";
				let completed = false;
				for (;;) {
					const { done, value } = await reader.read();
					if (done) break;
					buf += decoder.decode(value, { stream: true });
					const lines = buf.split("\n");
					buf = lines.pop() ?? "";
					for (const line of lines) {
						const trimmed = line.trim();
						if (!trimmed) continue;
						let ev: ProgressEvent;
						try {
							ev = JSON.parse(trimmed) as ProgressEvent;
						} catch {
							continue;
						}
						if ("fresh" in ev && typeof ev.fresh === "string") {
							keepFreshPointers(ev.fresh);
						} else if (ev.type === "progress") {
							if (ev.phase !== "done") setPhase(ev.phase);
							setScanned(ev.scanned);
							if (ev.total > 0) setTotal(ev.total);
							setFound(ev.found);
						} else if (ev.type === "error") {
							setError(ev.error || t.syncFailed);
							return;
						} else if (ev.type === "done") {
							completed = true;
						}
					}
				}
				if (completed) {
					persistCardReload();
					router.refresh();
				} else if (!signal.aborted) {
					setError(t.syncFailed);
				}
			} catch (err) {
				if (signal.aborted) return;
				setError(
					err instanceof Error && err.message ? err.message : t.syncFailed,
				);
			} finally {
				running.current = false;
			}
		},
		[router, t.syncFailed],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: attempt triggers explicit retry
	useEffect(() => {
		const ac = new AbortController();
		void runSync(ac.signal);
		return () => ac.abort();
	}, [runSync, attempt]);

	const pct =
		total > 0 ? Math.min(100, Math.round((scanned / total) * 100)) : 0;

	if (error) {
		return (
			<section className="community-sync is-error" role="alert">
				<WarningCircle size={28} weight="fill" aria-hidden="true" />
				<h2>{t.syncErrorTitle}</h2>
				<p>{error}</p>
				<button
					type="button"
					className="btn btn-primary btn-sm"
					onClick={() => setAttempt((a) => a + 1)}
				>
					<ArrowsClockwise size={16} aria-hidden="true" />
					{m.error.retry}
				</button>
			</section>
		);
	}

	const statusText =
		phase === "catalog"
			? t.syncPhaseCatalog
			: phase === "charts"
				? fill(t.syncPhaseCharts, { n: found })
				: fill(t.syncPhaseScanning, {
						done: scanned,
						total: total || onlineChartCount,
						found,
					});

	return (
		<section className="community-sync" aria-live="polite" aria-busy="true">
			<span className="frame-spinner" aria-hidden="true" />
			<h2>{t.syncTitle}</h2>
			<p className="community-sync-status">{statusText}</p>
			<div className="community-sync-bar" aria-hidden="true">
				<div
					className="community-sync-fill"
					style={{
						width: `${phase === "charts" ? 96 : Math.max(4, pct)}%`,
					}}
				/>
			</div>
			<p className="community-sync-note">{t.syncNote}</p>
		</section>
	);
}
