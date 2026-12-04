"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "@/components/LocaleLink";
import { SteadyButton } from "@/components/Tool";
import { ToolAlert } from "@/components/ToolAlert";
import { useActionCooldown } from "@/components/useActionCooldown";
import { useI18n } from "@/i18n/provider";
import { apiErrorText } from "@/lib/api-error";
import type { RefreshSummary } from "@/lib/refresh-summary";
import {
	cooldownMsFromServer,
	getPhiraRefreshUntil,
	getRefreshUntil,
	persistCardReload,
	persistCooldown,
	persistPhiraCooldown,
} from "@/lib/save-refresh";
import { readJsonWithTapWait, tapWaitFailed } from "@/lib/tap-wait";
import { fill } from "@/phi/lib/card-i18n";
import { cooldownClock, REFRESH_COOLDOWN_MS } from "@/server/cooldown";

export function RefreshButton({
	cooldownMs,
	scope = "phigros",
}: {
	cooldownMs: number;
	scope?: "phigros" | "phira";
}) {
	const { m } = useI18n();
	const phira = scope === "phira";
	const router = useRouter();
	const [pending, setPending] = useState(false);
	const [waitingTap, setWaitingTap] = useState(false);
	const [note, setNote] = useState<string | null>(null);
	const [linked, setLinked] = useState(false);
	const [practiceHit, setPracticeHit] = useState(false);
	const { remaining, cooling, message, showError, clearError } =
		useActionCooldown(
			cooldownMs,
			phira ? getPhiraRefreshUntil : getRefreshUntil,
		);

	const idleLabel = phira ? m.phiraAccount.refresh : m.refresh.save;
	const pendingLabel = phira ? m.phiraAccount.refreshing : m.refresh.pending;
	const failedLabel = phira ? m.phiraAccount.refreshFailed : m.refresh.failed;
	const wait = m.refresh.wait.replaceAll("{time}", cooldownClock(remaining));
	const waitWide = m.refresh.wait.replaceAll(
		"{time}",
		cooldownClock(REFRESH_COOLDOWN_MS),
	);
	const live = pending
		? waitingTap
			? m.refresh.waitingTap
			: pendingLabel
		: cooling
			? wait
			: idleLabel;

	async function onRefresh() {
		if (pending || cooling) return;
		clearError();
		setNote(null);
		setPending(true);
		setWaitingTap(false);
		try {
			const res = await fetch(phira ? "/api/phira/refresh" : "/api/refresh", {
				method: "POST",
			});
			const { httpStatus, data } = phira
				? {
						httpStatus: res.status,
						data: (await res.json().catch(() => ({}))) as Record<
							string,
							unknown
						>,
					}
				: await readJsonWithTapWait(res, () => setWaitingTap(true));
			if (tapWaitFailed(res, data)) {
				if (httpStatus === 429 || data.code === "refresh_cooldown") {
					const ms = cooldownMsFromServer(data, res.headers);
					if (phira) persistPhiraCooldown(ms);
					else persistCooldown(ms);
				}
				showError(
					apiErrorText(
						{ status: httpStatus },
						data,
						phira ? m.errors.phira_unavailable : m.errors.tapapi_unavailable,
						failedLabel,
					),
				);
				return;
			}
			persistCardReload();
			const ms = cooldownMsFromServer(data, res.headers);
			if (phira) persistPhiraCooldown(ms);
			else persistCooldown(ms);
			const summary = (data as { summary?: RefreshSummary | null }).summary;
			if (summary?.kind === "same") {
				setNote(m.refresh.same);
				setLinked(false);
				setPracticeHit(false);
			} else if (summary?.kind === "changed") {
				const parts: string[] = [];
				const [from, to] = summary.rks;
				if (from != null && to != null && from.toFixed(4) !== to.toFixed(4)) {
					parts.push(
						fill(m.refresh.sumRks, {
							from: from.toFixed(4),
							to: to.toFixed(4),
						}),
					);
				}
				if (summary.charts) {
					parts.push(fill(m.refresh.sumCharts, { n: summary.charts }));
				}
				if (summary.fc) parts.push(fill(m.refresh.sumFc, { n: summary.fc }));
				if (summary.ap) parts.push(fill(m.refresh.sumAp, { n: summary.ap }));
				if (!phira && summary.practiceReached) {
					parts.push(
						fill(m.refresh.sumPractice, { n: summary.practiceReached }),
					);
				}
				setNote(parts.length ? parts.join(" · ") : m.refresh.sumNone);
				setLinked(!phira && summary.charts > 0);
				setPracticeHit(!phira && Boolean(summary.practiceReached));
			}
			window.setTimeout(() => router.refresh(), 0);
		} catch {
			showError(failedLabel);
		} finally {
			setPending(false);
			setWaitingTap(false);
		}
	}

	return (
		<div className="tool">
			<SteadyButton
				className="btn-primary"
				type="button"
				aria-disabled={pending || cooling || undefined}
				aria-busy={pending || undefined}
				labels={[
					idleLabel,
					pendingLabel,
					...(phira ? [] : [m.refresh.waitingTap]),
					waitWide,
				]}
				onClick={() => void onRefresh()}
			>
				{live}
			</SteadyButton>
			{message ? <ToolAlert message={message} onDismiss={clearError} /> : null}
			{note && !message ? (
				<ToolAlert tone="note" message={note} onDismiss={() => setNote(null)}>
					{linked ? (
						<>
							{" "}
							<Link href="/trend" prefetch={false}>
								{m.refresh.seeChanges}
							</Link>
						</>
					) : null}
					{practiceHit ? (
						<>
							{" · "}
							<Link href="/targets#practice" prefetch={false}>
								{m.refresh.seePractice}
							</Link>
						</>
					) : null}
				</ToolAlert>
			) : null}
		</div>
	);
}
