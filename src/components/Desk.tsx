"use client";

import type { ReactNode } from "react";
import Link from "@/components/LocaleLink";
import { RefreshButton } from "@/components/RefreshButton";
import { useHydrated } from "@/components/Tool";
import { UnbindButton } from "@/components/UnbindButton";
import { localeTag } from "@/i18n/config";
import { formatDateTime } from "@/i18n/datetime";
import { useI18n } from "@/i18n/provider";
import type { SaveSource } from "@/phi/lib/cloud-sync";

export function SyncTime({ iso }: { iso: string }) {
	const { locale, m } = useI18n();
	const client = useHydrated();
	const d = new Date(iso);
	if (!Number.isFinite(d.getTime())) return <>{iso}</>;
	if (!client) {
		return (
			<time dateTime={iso} title="UTC+8">
				{formatDateTime(iso, locale)}
			</time>
		);
	}
	const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	return (
		<time dateTime={iso} title={m.me.timeZone.replaceAll("{zone}", zone)}>
			{d.toLocaleString(localeTag(locale), {
				dateStyle: "medium",
				timeStyle: "short",
			})}
		</time>
	);
}

export function Desk({
	title,
	rks,
	lastSyncedIso,
	saveSource,
	badge,
	switcher,
	publicHint,
	note,
	tools,
	nav,
	children,
}: {
	title: string;
	rks?: string;
	lastSyncedIso?: string;
	saveSource?: SaveSource;
	badge?: ReactNode;
	switcher?: ReactNode;
	publicHint?: boolean;
	note?: string;
	tools?: ReactNode;
	nav?: ReactNode;
	children?: ReactNode;
}) {
	const { m } = useI18n();
	return (
		<main id="content" className="page desk">
			{switcher}
			<header className="desk-mast">
				<div className="desk-id">
					<h1 className="desk-name">{title}</h1>
					{rks != null ? (
						<p className="desk-meta">
							<span>
								<span className="meta-label">{m.me.rks}</span>{" "}
								<span className="meta-value">{rks}</span>
							</span>
							<span>
								<span className="meta-label">{m.me.lastSynced}</span>{" "}
								<span className="meta-value">
									{lastSyncedIso ? (
										<SyncTime iso={lastSyncedIso} />
									) : (
										m.me.cachedSave
									)}
								</span>
							</span>
							{saveSource === "phibot" ? (
								<span>
									<Link
										className="save-badge"
										href="/account/tunnels"
										prefetch={false}
										title={m.me.savePhibotHint}
									>
										{m.account.phibotSave}
									</Link>
								</span>
							) : null}
							{badge ? <span>{badge}</span> : null}
						</p>
					) : null}
					{publicHint ? (
						<p className="desk-note">
							{m.public.hint}{" "}
							<Link className="desk-note-cta" href="/" prefetch={false}>
								{m.public.cta}
							</Link>
						</p>
					) : null}
				</div>
				{tools ? <div className="desk-tools">{tools}</div> : null}
			</header>
			{note ? <p className="desk-note desk-note-solo">{note}</p> : null}
			{nav}
			{children}
		</main>
	);
}

export function MeGate({
	reason,
	cooldown,
}: {
	reason: "banned" | "no_save";
	cooldown: number;
}) {
	const { m } = useI18n();
	if (reason === "banned") {
		return (
			<main id="content" className="page status-page desk-gate">
				<p className="status-code">{m.me.title}</p>
				<h1>{m.me.bannedTitle}</h1>
				<p className="lede">{m.me.banned}</p>
				<div className="status-actions">
					<Link className="btn btn-ghost" href="/" prefetch={false}>
						{m.error.home}
					</Link>
				</div>
			</main>
		);
	}
	return (
		<main id="content" className="page status-page desk-gate">
			<p className="status-code">{m.me.title}</p>
			<h1>{m.me.noSaveTitle}</h1>
			<p className="lede">{m.me.noSaveBody}</p>
			<div className="status-actions">
				<RefreshButton cooldownMs={cooldown} />
				<UnbindButton />
			</div>
		</main>
	);
}
