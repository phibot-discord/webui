"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useId, useState } from "react";
import Link from "@/components/LocaleLink";
import type { Messages } from "@/i18n/messages";
import { useI18n } from "@/i18n/provider";
import { localePath } from "@/lib/locale-path";
import { persistCardReload } from "@/lib/save-refresh";

type Device = {
	id: string;
	device: string;
	assignedAt: string;
	expiresAt: string;
	config: string;
	qr: string;
};

type Listing = {
	devices: Device[];
	max: number;
	leaseMinutes: number;
	skew: number;
};

type Refusal = { code?: string; retryMinutes?: number };

function errorText(
	t: Messages["device"],
	refusal: Refusal,
	max: number,
): string {
	if (refusal.code === "device_limit")
		return t.limit.replaceAll("{max}", String(max));
	if (refusal.code === "relay_full")
		return refusal.retryMinutes
			? t.fullUntil.replaceAll("{minutes}", String(refusal.retryMinutes))
			: t.full;
	if (refusal.code === "no_relay" || refusal.code === "relay_unavailable")
		return t.unavailable;
	return t.failed;
}

async function readListing(res: Response): Promise<Listing | Refusal> {
	const data = (await res.json().catch(() => ({}))) as Partial<
		Omit<Listing, "skew">
	> & { now?: string } & Refusal;
	if (!res.ok || !Array.isArray(data.devices))
		return { code: data.code, retryMinutes: data.retryMinutes };
	const now = Date.parse(data.now ?? "");
	return {
		devices: data.devices,
		max: data.max ?? data.devices.length,
		leaseMinutes: data.leaseMinutes ?? 180,
		skew: Number.isNaN(now) ? 0 : now - Date.now(),
	};
}

function countdown(ms: number): string {
	const seconds = Math.max(0, Math.ceil(ms / 1000));
	const two = (n: number) => String(n).padStart(2, "0");
	return `${Math.floor(seconds / 3600)}:${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`;
}

export function DeviceSetup({
	discord,
	caUrl,
}: {
	discord: boolean;
	caUrl: string;
}) {
	const { m, locale } = useI18n();
	const router = useRouter();
	const t = m.device;
	const ids = useId();
	const [listing, setListing] = useState<Listing>();
	const [shown, setShown] = useState<string>();
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string>();
	const [claiming, setClaiming] = useState(false);
	const [claimError, setClaimError] = useState<string>();
	const [revokeAsk, setRevokeAsk] = useState(false);
	const [revoking, setRevoking] = useState(false);
	const [revokeNote, setRevokeNote] = useState<{ ok: boolean; text: string }>();
	const [now, setNow] = useState<number>();

	useEffect(() => {
		if (!discord) return;
		let live = true;
		fetch("/api/save-relay/devices")
			.then(readListing)
			.then((got) => {
				if (live && "devices" in got) setListing(got);
			})
			.catch(() => undefined);
		return () => {
			live = false;
		};
	}, [discord]);

	useEffect(() => {
		if (!listing?.devices.length) return;
		const tick = () => setNow(Date.now() + listing.skew);
		tick();
		const timer = setInterval(tick, 1000);
		return () => clearInterval(timer);
	}, [listing]);

	async function create(e: FormEvent) {
		e.preventDefault();
		const device = name.trim();
		if (!device || busy) return;
		setBusy(true);
		setError(undefined);
		try {
			const res = await fetch("/api/save-relay/devices", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ device }),
			});
			const got = await readListing(res);
			if ("devices" in got) {
				setListing(got);
				setShown(got.devices.find((d) => d.device === device)?.id);
				setName("");
			} else {
				setError(errorText(t, got, listing?.max ?? 5));
			}
		} catch {
			setError(t.failed);
		} finally {
			setBusy(false);
		}
	}

	async function claim() {
		if (claiming) return;
		setClaiming(true);
		setClaimError(undefined);
		try {
			const res = await fetch("/api/bind/cloud-sync/claim", { method: "POST" });
			if (res.ok) {
				persistCardReload();
				router.replace(localePath("/me/b30", locale));
				return;
			}
			const data = (await res.json().catch(() => ({}))) as { code?: string };
			setClaimError(data.code === "no_save" ? t.claimNoSave : t.claimFailed);
		} catch {
			setClaimError(t.claimFailed);
		}
		setClaiming(false);
	}

	async function revoke() {
		if (revoking) return;
		setRevoking(true);
		setRevokeNote(undefined);
		try {
			const res = await fetch("/api/save-relay/revoke", { method: "POST" });
			const data = (await res.json().catch(() => ({}))) as {
				code?: string;
				rebound?: boolean | null;
			};
			if (res.ok) {
				setRevokeNote({
					ok: true,
					text: data.rebound === false ? t.revokeRebind : t.revokeDone,
				});
				setRevokeAsk(false);
			} else {
				setRevokeNote({
					ok: false,
					text: data.code === "no_account" ? t.revokeNoAccount : t.revokeFailed,
				});
			}
		} catch {
			setRevokeNote({ ok: false, text: t.revokeFailed });
		}
		setRevoking(false);
	}

	const left = (d: Device) =>
		now === undefined ? undefined : Date.parse(d.expiresAt) - now;
	const expiresIn = (d: Device) => {
		const ms = left(d);
		return ms === undefined
			? ""
			: t.expiresIn.replaceAll("{time}", countdown(ms));
	};
	const running = listing?.devices.filter((d) => (left(d) ?? 1) > 0) ?? [];
	const current = running.find((d) => d.id === shown);
	const ended =
		!current && listing?.devices.some((d) => d.id === shown) === true;
	const hours = String(
		Math.round(((listing?.leaseMinutes ?? 180) / 60) * 10) / 10,
	);

	return (
		<section className="bind-panel account-panel">
			<h1>{t.title}</h1>
			<p className="lede">{t.lede}</p>
			<p>
				<Link
					className="btn btn-ghost btn-sm"
					href="/save-guide"
					prefetch={false}
				>
					{t.guide}
				</Link>
			</p>
			{discord ? (
				<ol className="account-methods">
					<li className="account-method">
						<h2>{t.appTitle}</h2>
						<p>{t.appBody}</p>
					</li>
					<li className="account-method">
						<h2 id={`${ids}-profile`}>{t.profileTitle}</h2>
						<p>{t.profileBody.replaceAll("{hours}", hours)}</p>
						{running.length ? (
							<ul className="device-list">
								{running.map((d) => (
									<li key={d.id}>
										<span className="device-name">{d.device}</span>
										<span className="device-time" role="timer">
											{expiresIn(d)}
										</span>
										<button
											className="btn btn-ghost btn-sm"
											type="button"
											aria-expanded={shown === d.id}
											onClick={() =>
												setShown(shown === d.id ? undefined : d.id)
											}
										>
											{shown === d.id ? t.hide : t.show}
										</button>
									</li>
								))}
							</ul>
						) : listing ? (
							<p className="field-hint">{t.none}</p>
						) : null}
						{current ? (
							<div className="device-qr">
								{/* biome-ignore lint/performance/noImgElement: a data URL made for this request */}
								<img
									src={current.qr}
									alt={t.qrAlt.replaceAll("{device}", current.device)}
									width={320}
									height={320}
								/>
								<p className="device-time" role="timer">
									{expiresIn(current)}
								</p>
								<a
									className="btn btn-ghost"
									download="phibot-save.conf"
									href={`/api/save-relay/devices/file?id=${encodeURIComponent(current.id)}`}
								>
									{t.download}
								</a>
								<p>{t.comeBack}</p>
								<p className="field-hint">{t.keepPrivate}</p>
							</div>
						) : ended ? (
							<p role="status">{t.expired}</p>
						) : null}
						<form className="device-form" onSubmit={(e) => void create(e)}>
							<label className="field field-col">
								<span className="field-label">{t.nameLabel}</span>
								<input
									name="device"
									autoComplete="off"
									maxLength={32}
									value={name}
									onChange={(e) => setName(e.target.value)}
									placeholder={t.namePlaceholder}
								/>
							</label>
							{error ? (
								<p className="bind-error" role="alert">
									{error}
								</p>
							) : null}
							<button
								className="btn btn-primary"
								type="submit"
								disabled={busy || !name.trim()}
								aria-busy={busy || undefined}
							>
								{busy ? t.creating : t.create}
							</button>
						</form>
					</li>
					<li className="account-method">
						<h2>{t.certTitle}</h2>
						<p>{t.certBody}</p>
						<a className="btn btn-ghost btn-sm" href={caUrl}>
							{t.certDownload}
						</a>
					</li>
					<li className="account-method">
						<h2>{t.playTitle}</h2>
						<p>{t.playBody}</p>
					</li>
					<li className="account-method">
						<h2>{t.claimTitle}</h2>
						<p>{t.claimBody}</p>
						{claimError ? (
							<p className="bind-error" role="alert">
								{claimError}
							</p>
						) : null}
						<button
							className="btn btn-primary"
							type="button"
							disabled={claiming}
							aria-busy={claiming || undefined}
							onClick={() => void claim()}
						>
							{claiming ? t.claiming : t.claim}
						</button>
					</li>
					<li className="account-method">
						<h2>{t.revokeTitle}</h2>
						<p>{t.revokeBody}</p>
						{revokeNote ? (
							<p
								className={revokeNote.ok ? "account-notice" : "bind-error"}
								role={revokeNote.ok ? "status" : "alert"}
							>
								{revokeNote.text}
							</p>
						) : null}
						{revokeAsk ? (
							<>
								<p>{t.revokeConfirm}</p>
								<div className="migrate-actions">
									<button
										className="btn btn-primary"
										type="button"
										disabled={revoking}
										aria-busy={revoking || undefined}
										onClick={() => void revoke()}
									>
										{revoking ? t.revoking : t.revokeYes}
									</button>
									<button
										className="btn btn-ghost"
										type="button"
										disabled={revoking}
										onClick={() => setRevokeAsk(false)}
									>
										{t.revokeCancel}
									</button>
								</div>
							</>
						) : (
							<button
								className="btn btn-ghost"
								type="button"
								onClick={() => {
									setRevokeAsk(true);
									setRevokeNote(undefined);
								}}
							>
								{t.revoke}
							</button>
						)}
					</li>
				</ol>
			) : (
				<p className="bind-error" role="alert">
					{t.discordOnly}
				</p>
			)}
			<p>
				<Link className="btn btn-ghost btn-sm" href="/account" prefetch={false}>
					{t.back}
				</Link>
			</p>
		</section>
	);
}
