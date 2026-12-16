"use client";

import { linkDiscord } from "@/auth-actions";
import { LinkDiscordButton } from "@/components/LinkDiscordButton";
import Link from "@/components/LocaleLink";
import { SignInStatus } from "@/components/landing/SignIn";
import { SessionTokenRow } from "@/components/SessionTokenRow";
import { UnbindButton } from "@/components/UnbindButton";
import { useI18n } from "@/i18n/provider";
import type { PhiraBindSummary } from "@/lib/phira-account";
import { fill } from "@/phi/lib/card-i18n";
import type { SaveSource } from "@/phi/lib/cloud-sync";

export type AccountLinkError = "discord_taken" | "link_expired" | "link_failed";

export function AccountView({
	viaTap,
	tapLinked,
	hasToken,
	saveSource,
	deviceSetup,
	linkError,
	linkedOk,
	phira,
}: {
	viaTap: boolean;
	tapLinked: boolean;
	hasToken: boolean;
	saveSource?: SaveSource;
	deviceSetup: boolean;
	linkError?: AccountLinkError;
	linkedOk: boolean;
	phira?: PhiraBindSummary | null;
}) {
	const { m } = useI18n();
	const t = m.account;
	const notice = linkError ? t[linkError] : linkedOk ? t.linkedOk : undefined;
	return (
		<section className="bind-panel account-panel">
			<h1>{t.title}</h1>
			<p className="lede">{t.lede}</p>
			{notice ? (
				<p
					className={linkError ? "bind-error" : "account-notice"}
					role={linkError ? "alert" : "status"}
				>
					{notice}
				</p>
			) : null}
			<ul className="account-methods">
				<li className="account-method" data-shared-card="">
					<div className="account-method-head">
						<h2 id="taptap">{t.taptap}</h2>
						<span
							className={`account-state${viaTap || tapLinked ? " is-on" : ""}`}
						>
							{viaTap ? t.thisLogin : tapLinked ? t.linked : t.notLinked}
						</span>
					</div>
					<p>{viaTap ? t.tapHere : tapLinked ? t.tapLinked : t.tapHint}</p>
				</li>
				<li className="account-method" data-shared-card="">
					<div className="account-method-head">
						<h2 id="discord">{t.discord}</h2>
						<span className={`account-state${viaTap ? "" : " is-on"}`}>
							{viaTap ? t.notLinked : t.thisLogin}
						</span>
					</div>
					<p>{viaTap ? t.linkDiscordLede : t.discordHere}</p>
					{viaTap ? (
						<form action={linkDiscord}>
							<LinkDiscordButton />
							<SignInStatus />
						</form>
					) : null}
				</li>
				<li className="account-method" data-shared-card="">
					<div className="account-method-head">
						<h2 id="save">{t.save}</h2>
						{saveSource === "phibot" ? (
							<span className="save-badge">{t.phibotSave}</span>
						) : (
							<span className={`account-state${saveSource ? " is-on" : ""}`}>
								{saveSource ? t.taptap : t.notLinked}
							</span>
						)}
					</div>
					<p>
						{saveSource === "phibot"
							? t.savePhibotLede
							: saveSource
								? t.saveTaptapLede
								: t.saveNone}
					</p>
					{deviceSetup ? (
						<>
							{saveSource === "phibot" ? null : <p>{t.savePhibotOffer}</p>}
							<Link
								className="btn btn-ghost btn-sm"
								href="/account/tunnels"
								prefetch={false}
							>
								{t.deviceOpen}
							</Link>
						</>
					) : null}
				</li>
				<SessionTokenRow hasToken={hasToken} />
				<li className="account-method" data-shared-card="">
					<div className="account-method-head">
						<h2 id="phira">{m.phiraAccount.accountTitle}</h2>
						<span className={`account-state${phira ? " is-on" : ""}`}>
							{phira ? t.linked : t.notLinked}
						</span>
					</div>
					<p>
						{phira
							? fill(m.phiraAccount.accountBound, {
									name: phira.name,
									id: phira.id,
									rks: phira.rks.toFixed(4),
								})
							: m.phiraAccount.accountUnbound}
					</p>
					<div className="account-method-actions">
						{phira ? (
							<>
								<Link
									className="btn btn-ghost btn-sm"
									href="/me/phira/b30"
									prefetch={false}
								>
									{m.phiraAccount.accountOpen}
								</Link>
								<UnbindButton scope="phira" small />
							</>
						) : (
							<Link
								className="btn btn-ghost btn-sm"
								href="/me/phira"
								prefetch={false}
							>
								{m.phiraAccount.accountBind}
							</Link>
						)}
					</div>
				</li>
				<li className="account-method" data-shared-card="">
					<div className="account-method-head">
						<h2>{t.migrateTitle}</h2>
					</div>
					<p>{t.migrateLede}</p>
					<Link
						className="btn btn-ghost btn-sm"
						href="/account/migrate"
						prefetch={false}
					>
						{t.migrateOpen}
					</Link>
				</li>
			</ul>
		</section>
	);
}
