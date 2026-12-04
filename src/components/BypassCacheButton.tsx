"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { SteadyButton } from "@/components/Tool";
import { useActionCooldown } from "@/components/useActionCooldown";
import { useI18n } from "@/i18n/provider";
import {
	cooldownMsFromServer,
	getBypassUntil,
	getCommunityBypassUntil,
	getPhiraBypassUntil,
	persistBustEpoch,
	persistBypassCooldown,
	persistCardReload,
	persistCommunityBustEpoch,
	persistCommunityBypassCooldown,
	persistPhiraBustEpoch,
	persistPhiraBypassCooldown,
} from "@/lib/save-refresh";
import { BYPASS_CACHE_COOLDOWN_MS, cooldownClock } from "@/server/cooldown";

export function BypassCacheButton({
	scope = "phigros",
}: {
	scope?: "phigros" | "phira" | "community";
}) {
	const { m } = useI18n();
	const phira = scope === "phira";
	const community = scope === "community";
	const router = useRouter();
	const hintId = useId();
	const [pending, setPending] = useState(false);
	const { remaining, cooling, message, showError, clearError } =
		useActionCooldown(
			0,
			community
				? getCommunityBypassUntil
				: phira
					? getPhiraBypassUntil
					: getBypassUntil,
		);

	const wait = m.refresh.wait.replaceAll("{time}", cooldownClock(remaining));
	const waitWide = m.refresh.wait.replaceAll(
		"{time}",
		cooldownClock(BYPASS_CACHE_COOLDOWN_MS),
	);
	const live = pending
		? m.refresh.bypassPending
		: cooling
			? wait
			: m.refresh.bypass;

	async function onBypass() {
		if (pending || cooling) return;
		clearError();
		setPending(true);
		try {
			const res = await fetch(
				community
					? "/api/phira-community/cache/bypass"
					: phira
						? "/api/phira/cache/bypass"
						: "/api/cache/bypass",
				{ method: "POST" },
			);
			const data = (await res.json().catch(() => ({}))) as {
				error?: string;
				code?: string;
				ok?: boolean;
				epoch?: string;
				cooldownMs?: number;
				retryAfter?: number;
			};
			if (!res.ok || data.ok !== true) {
				if (res.status === 429 || data.code === "cache_bypass_cooldown") {
					const ms = cooldownMsFromServer(data, res.headers);
					if (community) persistCommunityBypassCooldown(ms);
					else if (phira) persistPhiraBypassCooldown(ms);
					else persistBypassCooldown(ms);
				}
				showError(data.error || m.refresh.bypassFailed);
				return;
			}
			if (data.epoch) {
				if (community) persistCommunityBustEpoch(data.epoch);
				else if (phira) persistPhiraBustEpoch(data.epoch);
				else persistBustEpoch(data.epoch);
			}
			persistCardReload();
			const ms = cooldownMsFromServer(data, res.headers);
			if (community) persistCommunityBypassCooldown(ms);
			else if (phira) persistPhiraBypassCooldown(ms);
			else persistBypassCooldown(ms);
			window.setTimeout(() => router.refresh(), 0);
		} catch {
			showError(m.refresh.bypassFailed);
		} finally {
			setPending(false);
		}
	}

	return (
		<div className="menu-item">
			<SteadyButton
				className="btn-ghost menu-btn"
				type="button"
				aria-disabled={pending || cooling || undefined}
				aria-busy={pending || undefined}
				aria-describedby={hintId}
				labels={[m.refresh.bypass, m.refresh.bypassPending, waitWide]}
				onClick={() => void onBypass()}
			>
				{live}
			</SteadyButton>
			<p className="menu-hint" id={hintId}>
				{m.refresh.bypassHint}
			</p>
			{message ? (
				<p className="field-error" role="alert">
					{message}
				</p>
			) : null}
		</div>
	);
}
