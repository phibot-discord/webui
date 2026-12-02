"use client";

import {
	type FormEvent,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	ArrowsClockwise,
	BookOpenText,
	DeviceMobile,
	DotsThree,
	DownloadSimple,
	Eye,
	EyeSlash,
	LockSimple,
	Timer,
} from "@/components/icons";
import Link from "@/components/LocaleLink";
import { SegRadio } from "@/components/SegRadio";
import type { Messages } from "@/i18n/messages";
import { useI18n } from "@/i18n/provider";
import { persistCardReload } from "@/lib/save-refresh";
import { fill } from "@/phi/lib/card-i18n";

type Device = {
	id: string;
	device: string;
	port: number;
	assignedAt: string;
	expiresAt: string;
	renewedAt: string | null;
	lastUsedAt: string | null;
	config: string;
	qr: string;
};

type SaveSummary = { rks: number | null; challengeModeRank: number | null };

type SaveFile = {
	id: string;
	size: number | null;
	createdAt: string;
	modifiedAt: string | null;
	summary: SaveSummary | null;
};

type Backup = SaveFile & { pinned: boolean; replacedAt: string | null };

type Backups = {
	keep: number;
	maxKeep: number;
	current: SaveFile | null;
	backups: Backup[];
};

type Listing = {
	devices: Device[];
	max: number;
	leaseMinutes: number;
	renewMinutes: number;
	skew: number;
};

type Refusal = { code?: string; retryMinutes?: number; renewAt?: string };

type Note = { ok: boolean; text: string };

const IN_USE_MS = 30 * 60_000;

async function readListing(
	res: Response,
): Promise<(Listing & { backups?: Backups | null }) | Refusal> {
	const data = (await res.json().catch(() => ({}))) as Partial<
		Omit<Listing, "skew">
	> & { now?: string; backups?: Backups | null } & Refusal;
	if (!res.ok || !Array.isArray(data.devices))
		return {
			code: data.code,
			retryMinutes: data.retryMinutes,
			renewAt: data.renewAt,
		};
	const now = Date.parse(data.now ?? "");
	return {
		devices: data.devices,
		max: data.max ?? data.devices.length,
		leaseMinutes: data.leaseMinutes ?? 30 * 24 * 60,
		renewMinutes: data.renewMinutes ?? 5 * 24 * 60,
		skew: Number.isNaN(now) ? 0 : now - Date.now(),
		...("backups" in data ? { backups: data.backups } : {}),
	};
}

function tunnelError(
	t: Messages["tunnels"],
	refusal: Refusal,
	max: number,
	date: (ms: number) => string,
): string {
	switch (refusal.code) {
		case "device_limit":
			return fill(t.limit, { max });
		case "relay_full":
			return refusal.retryMinutes
				? fill(t.fullUntil, { minutes: refusal.retryMinutes })
				: t.full;
		case "name_taken":
			return t.nameTaken;
		case "not_yet":
			return refusal.renewAt
				? fill(t.notYetUntil, { date: date(Date.parse(refusal.renewAt)) })
				: t.notYet;
		case "no_tunnel":
			return t.gone;
		case "no_relay":
		case "relay_unavailable":
			return t.unavailable;
		default:
			return t.failed;
	}
}

function backupError(
	t: Messages["tunnels"],
	code: string | undefined,
	keep: number,
) {
	switch (code) {
		case "pin_limit":
			return fill(t.pinLimit, { keep });
		case "unpin_first":
			return t.unpinFirst;
		case "no_summary":
			return t.noSummary;
		case "current":
			return t.isCurrent;
		case "no_file":
			return t.backupGone;
		case "no_save":
		case "no_account":
			return t.noSave;
		default:
			return t.failed;
	}
}

export function TunnelsPanel({
	discord,
	caUrl,
}: {
	discord: boolean;
	caUrl: string;
}) {
	const { m, locale } = useI18n();
	const t = m.tunnels;
	const ids = useId();
	const [listing, setListing] = useState<Listing>();
	const [backups, setBackups] = useState<Backups | null>();
	const [loadError, setLoadError] = useState<string>();
	const [now, setNow] = useState(() => Date.now());
	const [shown, setShown] = useState<string>();
	const [busy, setBusy] = useState<string>();
	const [notes, setNotes] = useState<Record<string, Note>>({});
	const [renaming, setRenaming] = useState<{ id: string; name: string }>();
	const [confirming, setConfirming] = useState<string>();
	const [name, setName] = useState("");
	const [createError, setCreateError] = useState<string>();
	const [copied, setCopied] = useState<string>();
	const [askBackup, setAskBackup] = useState<{
		id: string;
		action: "restore" | "delete";
	}>();
	const [backupNote, setBackupNote] = useState<Note>();
	const [menu, setMenu] = useState<string>();
	const menuRef = useRef<HTMLDivElement>(null);
	const [revokeAsk, setRevokeAsk] = useState(false);
	const [revokeNote, setRevokeNote] = useState<Note>();

	const rtf = useMemo(
		() => new Intl.RelativeTimeFormat(locale, { numeric: "auto" }),
		[locale],
	);
	const dateFmt = useMemo(
		() => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }),
		[locale],
	);
	const dateTimeFmt = useMemo(
		() =>
			new Intl.DateTimeFormat(locale, {
				dateStyle: "medium",
				timeStyle: "short",
			}),
		[locale],
	);
	const date = (ms: number) => dateFmt.format(ms);
	const dateTime = (ms: number) => dateTimeFmt.format(ms);
	const relative = (ms: number) => {
		const diff = ms - now;
		const abs = Math.abs(diff);
		if (abs < 60_000) return rtf.format(0, "second");
		if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), "minute");
		if (abs < 86_400_000)
			return rtf.format(Math.round(diff / 3_600_000), "hour");
		return rtf.format(Math.round(diff / 86_400_000), "day");
	};

	useEffect(() => {
		if (!discord) return;
		let live = true;
		fetch("/api/save-relay/devices")
			.then(readListing)
			.then((got) => {
				if (!live) return;
				if ("devices" in got) {
					setListing(got);
					setBackups(got.backups ?? null);
				} else {
					setLoadError(t.unavailable);
				}
			})
			.catch(() => live && setLoadError(t.unavailable));
		return () => {
			live = false;
		};
	}, [discord, t.unavailable]);

	useEffect(() => {
		if (!listing) return;
		const tick = () => setNow(Date.now() + listing.skew);
		tick();
		const timer = setInterval(tick, 30_000);
		return () => clearInterval(timer);
	}, [listing]);

	useEffect(() => {
		if (!menu) return;
		const close = (e: MouseEvent | KeyboardEvent) => {
			if (
				e instanceof KeyboardEvent
					? e.key === "Escape"
					: !menuRef.current?.contains(e.target as Node)
			)
				setMenu(undefined);
		};
		document.addEventListener("mousedown", close);
		document.addEventListener("keydown", close);
		return () => {
			document.removeEventListener("mousedown", close);
			document.removeEventListener("keydown", close);
		};
	}, [menu]);

	const left = (d: Device) => Date.parse(d.expiresAt) - now;
	const running = listing?.devices.filter((d) => left(d) > 0) ?? [];
	const renewWindow = (listing?.renewMinutes ?? 7200) * 60_000;
	const ending = running.filter((d) => left(d) <= renewWindow);
	const leaseDays = Math.round((listing?.leaseMinutes ?? 43_200) / 1440);
	const renewDays = Math.round((listing?.renewMinutes ?? 7200) / 1440);

	function applyListing(got: Listing & { backups?: Backups | null }) {
		setListing(got);
		if ("backups" in got) setBackups(got.backups ?? null);
	}

	async function tunnelCall(
		key: string,
		url: string,
		body: unknown,
	): Promise<(Listing & { backups?: Backups | null }) | Refusal> {
		setBusy(key);
		try {
			const res = await fetch(url, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
			const got = await readListing(res);
			if ("devices" in got) applyListing(got);
			return got;
		} catch {
			return { code: "failed" };
		} finally {
			setBusy(undefined);
		}
	}

	const note = (id: string, value: Note | undefined) =>
		setNotes((all) => {
			const next = { ...all };
			if (value) next[id] = value;
			else delete next[id];
			return next;
		});

	async function create(e: FormEvent) {
		e.preventDefault();
		const device = name.trim();
		if (!device || busy) return;
		setCreateError(undefined);
		const got = await tunnelCall("create", "/api/save-relay/devices", {
			device,
		});
		if ("devices" in got) {
			setShown(got.devices.find((d) => d.device === device)?.id);
			setName("");
		} else {
			setCreateError(tunnelError(t, got, listing?.max ?? 5, date));
		}
	}

	async function change(
		d: Device,
		action: "renew" | "rename" | "revoke",
		device?: string,
	) {
		note(d.id, undefined);
		const got = await tunnelCall(
			`${action}:${d.id}`,
			"/api/save-relay/devices/change",
			{
				action,
				id: d.id,
				device,
			},
		);
		if (!("devices" in got)) {
			note(d.id, {
				ok: false,
				text: tunnelError(t, got, listing?.max ?? 5, date),
			});
			if (got.code === "no_tunnel")
				fetch("/api/save-relay/devices")
					.then(readListing)
					.then((fresh) => "devices" in fresh && applyListing(fresh))
					.catch(() => undefined);
			return false;
		}
		if (action === "renew") {
			const after = got.devices.find((x) => x.id === d.id);
			if (after)
				note(d.id, {
					ok: true,
					text: fill(t.renewDone, { date: date(Date.parse(after.expiresAt)) }),
				});
		}
		if (action === "rename") setRenaming(undefined);
		if (action === "revoke") {
			setConfirming(undefined);
			if (shown === d.id) setShown(undefined);
		}
		return true;
	}

	async function renewAll() {
		for (const d of ending) await change(d, "renew");
	}

	async function copy(d: Device) {
		try {
			await navigator.clipboard.writeText(d.config);
			setCopied(d.id);
			setTimeout(() => setCopied((c) => (c === d.id ? undefined : c)), 2000);
		} catch {
			note(d.id, { ok: false, text: t.copyFailed });
		}
	}

	async function backupCall(
		key: string,
		body: { action: string; id?: string; keep?: number },
	) {
		setBusy(key);
		setBackupNote(undefined);
		try {
			const res = await fetch("/api/save-relay/backups", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
			const data = (await res.json().catch(() => ({}))) as {
				backups?: Backups;
				reread?: boolean | null;
				code?: string;
			};
			if (res.ok && data.backups) {
				setBackups(data.backups);
				setAskBackup(undefined);
				if (body.action === "restore") {
					if (data.reread) persistCardReload();
					setBackupNote({
						ok: true,
						text: data.reread ? `${t.restored} ${t.restoredHere}` : t.restored,
					});
				}
				return;
			}
			setBackupNote({
				ok: false,
				text: backupError(t, data.code, backups?.keep ?? 1),
			});
		} catch {
			setBackupNote({ ok: false, text: t.failed });
		} finally {
			setBusy(undefined);
		}
	}

	async function revoke() {
		if (busy) return;
		setBusy("signout");
		setRevokeNote(undefined);
		try {
			const res = await fetch("/api/save-relay/revoke", { method: "POST" });
			const data = (await res.json().catch(() => ({}))) as {
				code?: string;
				rebound?: boolean | null;
			};
			if (res.ok) {
				const rebound =
					data.rebound !== false ||
					(await fetch("/api/bind/cloud-sync/claim", { method: "POST" })
						.then((r) => r.ok)
						.catch(() => false));
				if (rebound && data.rebound === false) persistCardReload();
				setRevokeNote({
					ok: true,
					text: rebound ? t.revokeDone : t.revokeRebind,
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
		setBusy(undefined);
	}

	const challenge = (rank: number | null) => {
		if (!rank) return null;
		const color = m.migrate.challengeColors[Math.floor(rank / 100)];
		return color ? `${color} ${rank % 100}` : String(rank);
	};

	const saveFacts = (f: SaveFile) => {
		const facts: string[] = [];
		const rank = challenge(f.summary?.challengeModeRank ?? null);
		if (rank) facts.push(fill(t.challenge, { rank }));
		if (f.size)
			facts.push(
				fill(t.size, { size: Math.max(1, Math.round(f.size / 1024)) }),
			);
		return facts.join(" · ");
	};

	const pinned = backups?.backups.filter((b) => b.pinned).length ?? 0;
	const leaseMs = (listing?.leaseMinutes ?? 43_200) * 60_000;
	const next = [...running].sort(
		(a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt),
	)[0];
	const lastSync = backups?.current
		? Date.parse(backups.current.modifiedAt ?? backups.current.createdAt)
		: null;

	if (!discord)
		return (
			<div className="save-page">
				<header className="save-hero">
					<div className="save-hero-text">
						<p className="save-eyebrow">{t.eyebrow}</p>
						<h1>{t.title}</h1>
					</div>
				</header>
				<p className="bind-error" role="alert">
					{t.discordOnly}
				</p>
				<p>
					<Link
						className="btn btn-ghost btn-sm"
						href="/account"
						prefetch={false}
					>
						{t.back}
					</Link>
				</p>
			</div>
		);

	return (
		<div className="save-page">
			<header className="save-hero">
				<div className="save-hero-text">
					<p className="save-eyebrow">{t.eyebrow}</p>
					<h1>{t.title}</h1>
					<p className="lede">
						{fill(t.lede, { days: leaseDays, renew: renewDays })}
					</p>
				</div>
				<div className="save-hero-actions">
					<Link className="btn btn-ghost" href="/save-guide" prefetch={false}>
						<BookOpenText size={18} aria-hidden />
						{t.guide}
					</Link>
					<a className="btn btn-ghost" href={caUrl}>
						<LockSimple size={18} weight="bold" aria-hidden />
						{t.certDownload}
					</a>
				</div>
			</header>

			{ending.length ? (
				<div className="save-alert" role="status">
					<Timer size={22} weight="bold" aria-hidden />
					<div className="save-alert-text">
						<p className="save-alert-title">
							{ending.length === 1
								? fill(t.endingOne, {
										device: ending[0]?.device ?? "",
										when: relative(Date.parse(ending[0]?.expiresAt ?? "")),
									})
								: fill(t.endingMany, { count: ending.length })}
						</p>
						<p>{fill(t.endingBody, { days: leaseDays })}</p>
					</div>
					<button
						className="btn btn-primary"
						type="button"
						disabled={Boolean(busy)}
						aria-busy={busy?.startsWith("renew:") || undefined}
						onClick={() => void renewAll()}
					>
						{busy?.startsWith("renew:")
							? t.renewing
							: ending.length === 1
								? fill(t.renew, { days: leaseDays })
								: fill(t.renewAll, { days: leaseDays })}
					</button>
				</div>
			) : null}

			<dl className="save-stats">
				<div>
					<dt>{t.statDevices}</dt>
					<dd>
						{listing ? running.length : "–"}
						<span className="save-stat-of"> / {listing?.max ?? 5}</span>
					</dd>
				</div>
				<div>
					<dt>{t.statNext}</dt>
					<dd>{next ? relative(Date.parse(next.expiresAt)) : t.statNone}</dd>
					{next ? <span className="save-stat-sub">{next.device}</span> : null}
				</div>
				<div>
					<dt>{t.statSync}</dt>
					<dd>{lastSync ? relative(lastSync) : t.statNone}</dd>
					{lastSync ? (
						<span className="save-stat-sub">{dateTime(lastSync)}</span>
					) : null}
				</div>
				<div>
					<dt>{t.statBackups}</dt>
					<dd>
						{backups
							? fill(t.statBackupsValue, { count: backups.backups.length })
							: t.statNone}
					</dd>
					{pinned ? (
						<span className="save-stat-sub">
							{fill(t.statPinned, { count: pinned })}
						</span>
					) : null}
				</div>
			</dl>

			<div className="save-layout">
				<div className="save-main">
					<section className="save-panel" aria-labelledby={`${ids}-devices`}>
						<div className="save-panel-head">
							<h2 id={`${ids}-devices`}>{t.devicesTitle}</h2>
							{listing ? (
								<span className="save-count">
									{fill(t.count, { count: running.length, max: listing.max })}
								</span>
							) : null}
						</div>
						{loadError ? (
							<p className="bind-error" role="alert">
								{loadError}
							</p>
						) : !listing ? (
							<p className="field-hint" aria-busy="true">
								{t.loading}
							</p>
						) : (
							<ul className="tunnel-grid">
								{running.map((d) => {
									const ms = left(d);
									const used = d.lastUsedAt ? Date.parse(d.lastUsedAt) : null;
									const renewable = ms <= renewWindow;
									const state =
										used !== null && now - used < IN_USE_MS
											? "active"
											: renewable
												? "ending"
												: used === null
													? "new"
													: "idle";
									const n = notes[d.id];
									const share = Math.max(
										2,
										Math.min(100, (ms / leaseMs) * 100),
									);
									return (
										<li
											key={d.id}
											className={`tunnel-card${renewable ? " is-ending" : ""}`}
										>
											<div className="tunnel-card-head">
												<span className="tunnel-icon" aria-hidden="true">
													<DeviceMobile size={20} />
												</span>
												<div className="tunnel-card-title">
													<span className="tunnel-name">{d.device}</span>
													<span className={`tunnel-state is-${state}`}>
														{state === "active"
															? t.stateActive
															: state === "ending"
																? t.stateEnding
																: state === "new"
																	? t.stateNew
																	: t.stateIdle}
													</span>
												</div>
												<div
													className="tunnel-more"
													ref={menu === d.id ? menuRef : undefined}
												>
													<button
														className="btn btn-quiet btn-icon btn-sm"
														type="button"
														aria-label={t.more}
														title={t.more}
														aria-expanded={menu === d.id}
														aria-haspopup="menu"
														onClick={() =>
															setMenu(menu === d.id ? undefined : d.id)
														}
													>
														<DotsThree size={20} weight="bold" aria-hidden />
													</button>
													{menu === d.id ? (
														<div className="tunnel-menu" role="menu">
															<button
																type="button"
																role="menuitem"
																onClick={() => {
																	setMenu(undefined);
																	setRenaming({ id: d.id, name: d.device });
																}}
															>
																{t.rename}
															</button>
															<button
																type="button"
																role="menuitem"
																onClick={() => {
																	setMenu(undefined);
																	void copy(d);
																}}
															>
																{copied === d.id ? t.copied : t.copy}
															</button>
															<button
																type="button"
																role="menuitem"
																className="is-danger"
																onClick={() => {
																	setMenu(undefined);
																	setConfirming(d.id);
																}}
															>
																{t.invalidate}
															</button>
														</div>
													) : null}
												</div>
											</div>
											<div className="tunnel-life">
												<div className="tunnel-life-bar" aria-hidden="true">
													<i style={{ width: `${share}%` }} />
												</div>
												<div className="tunnel-life-text">
													<span>
														{t.ends}{" "}
														<time
															dateTime={d.expiresAt}
															title={dateTime(Date.parse(d.expiresAt))}
														>
															{relative(Date.parse(d.expiresAt))}
														</time>
													</span>
													<span className="tunnel-life-date">
														{date(Date.parse(d.expiresAt))}
													</span>
												</div>
											</div>
											<dl className="tunnel-meta">
												<div>
													<dt>{t.lastUsed}</dt>
													<dd>
														{used === null ? (
															t.never
														) : (
															<time
																dateTime={d.lastUsedAt ?? ""}
																title={dateTime(used)}
															>
																{relative(used)}
															</time>
														)}
													</dd>
												</div>
												<div>
													<dt>{d.renewedAt ? t.renewedOn : t.made}</dt>
													<dd>
														{date(Date.parse(d.renewedAt ?? d.assignedAt))}
													</dd>
												</div>
												<div>
													<dt>{t.port}</dt>
													<dd>{d.port || "–"}</dd>
												</div>
											</dl>
											<div className="tunnel-card-actions">
												{renewable ? (
													<button
														className="btn btn-primary btn-sm"
														type="button"
														disabled={Boolean(busy)}
														aria-busy={busy === `renew:${d.id}` || undefined}
														onClick={() => void change(d, "renew")}
													>
														<ArrowsClockwise
															size={16}
															weight="bold"
															aria-hidden
														/>
														{busy === `renew:${d.id}`
															? t.renewing
															: fill(t.renew, { days: leaseDays })}
													</button>
												) : null}
												<button
													className="btn btn-ghost btn-sm"
													type="button"
													aria-expanded={shown === d.id}
													onClick={() =>
														setShown(shown === d.id ? undefined : d.id)
													}
												>
													{shown === d.id ? (
														<EyeSlash size={16} aria-hidden />
													) : (
														<Eye size={16} aria-hidden />
													)}
													{shown === d.id ? t.hide : t.show}
												</button>
												<a
													className="btn btn-ghost btn-sm"
													download="phibot-save.conf"
													href={`/api/save-relay/devices/file?id=${encodeURIComponent(d.id)}`}
												>
													<DownloadSimple size={16} weight="bold" aria-hidden />
													{t.download}
												</a>
											</div>
											{!renewable ? (
												<p className="tunnel-hint">
													{fill(t.renewFrom, {
														date: date(Date.parse(d.expiresAt) - renewWindow),
													})}
												</p>
											) : null}
											{renaming?.id === d.id ? (
												<form
													className="tunnel-panel"
													onSubmit={(e) => {
														e.preventDefault();
														const next = renaming.name.trim();
														if (next && next !== d.device)
															void change(d, "rename", next);
														else setRenaming(undefined);
													}}
												>
													<label className="field field-col">
														<span className="field-label">{t.renameLabel}</span>
														<input
															autoComplete="off"
															maxLength={32}
															value={renaming.name}
															onChange={(e) =>
																setRenaming({ id: d.id, name: e.target.value })
															}
														/>
													</label>
													<div className="migrate-actions">
														<button
															className="btn btn-primary btn-sm"
															type="submit"
															disabled={Boolean(busy) || !renaming.name.trim()}
														>
															{t.save}
														</button>
														<button
															className="btn btn-ghost btn-sm"
															type="button"
															onClick={() => setRenaming(undefined)}
														>
															{t.cancel}
														</button>
													</div>
												</form>
											) : null}
											{confirming === d.id ? (
												<div className="tunnel-panel tunnel-confirm">
													<p>
														{fill(t.invalidateConfirm, { device: d.device })}
													</p>
													<div className="migrate-actions">
														<button
															className="btn btn-danger btn-sm"
															type="button"
															disabled={Boolean(busy)}
															aria-busy={busy === `revoke:${d.id}` || undefined}
															onClick={() => void change(d, "revoke")}
														>
															{busy === `revoke:${d.id}`
																? t.invalidating
																: t.invalidateYes}
														</button>
														<button
															className="btn btn-ghost btn-sm"
															type="button"
															onClick={() => setConfirming(undefined)}
														>
															{t.cancel}
														</button>
													</div>
												</div>
											) : null}
											{n ? (
												<p
													className={n.ok ? "account-notice" : "bind-error"}
													role={n.ok ? "status" : "alert"}
												>
													{n.text}
												</p>
											) : null}
											{shown === d.id ? (
												<div className="tunnel-panel tunnel-qr">
													{/* biome-ignore lint/performance/noImgElement: a data URL made for this request */}
													<img
														src={d.qr}
														alt={fill(t.qrAlt, { device: d.device })}
														width={320}
														height={320}
													/>
													<p className="field-hint">{t.keepPrivate}</p>
												</div>
											) : null}
										</li>
									);
								})}
								{running.length < listing.max ? (
									<li className="tunnel-card tunnel-add">
										<form
											className="tunnel-add-form"
											onSubmit={(e) => void create(e)}
										>
											<h3>{running.length ? t.addCta : t.addTitle}</h3>
											<p className="field-hint">
												{running.length ? t.addBody : t.none}
											</p>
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
											{createError ? (
												<p className="bind-error" role="alert">
													{createError}
												</p>
											) : null}
											<button
												className="btn btn-primary"
												type="submit"
												disabled={Boolean(busy) || !name.trim()}
												aria-busy={busy === "create" || undefined}
											>
												{busy === "create" ? t.creating : t.create}
											</button>
										</form>
									</li>
								) : null}
							</ul>
						)}
						{listing && running.length >= listing.max ? (
							<p className="field-hint">
								{fill(t.limit, { max: listing.max })}
							</p>
						) : null}
					</section>

					<section className="save-panel" aria-labelledby={`${ids}-backups`}>
						<div className="save-panel-head">
							<h2 id={`${ids}-backups`}>{t.backupsTitle}</h2>
						</div>
						<p className="save-panel-lede">{t.backupsBody}</p>
						{backups === undefined ? (
							listing || loadError ? null : (
								<p className="field-hint" aria-busy="true">
									{t.loading}
								</p>
							)
						) : backups === null ||
							(!backups.current && !backups.backups.length) ? (
							<p className="field-hint">{t.noSave}</p>
						) : (
							<>
								<SegRadio
									legend={t.keepLabel}
									value={backups.keep}
									options={Array.from({ length: backups.maxKeep }, (_, i) => ({
										value: i + 1,
										label: String(i + 1),
										disabled: i + 1 < pinned,
									}))}
									onChange={(keep) =>
										void backupCall("keep", { action: "keep", keep })
									}
									status={busy === "keep" ? t.saving : undefined}
									note={fill(t.keepHint, { total: backups.maxKeep + 1 })}
								/>
								<ol className="backup-timeline">
									{backups.current ? (
										<li className="backup-item is-current">
											<span className="backup-dot" aria-hidden="true" />
											<div className="backup-body">
												<div className="backup-head">
													<span className="backup-label">{t.current}</span>
													<time className="backup-time">
														{dateTime(
															Date.parse(
																backups.current.modifiedAt ??
																	backups.current.createdAt,
															),
														)}
													</time>
												</div>
												<p className="backup-facts">
													{backups.current.summary?.rks != null ? (
														<strong>
															{fill(t.rks, {
																rks: backups.current.summary.rks.toFixed(4),
															})}
														</strong>
													) : null}{" "}
													{saveFacts(backups.current)}
												</p>
												<div className="backup-actions">
													<a
														className="btn btn-ghost btn-sm"
														href={`/api/save-relay/backups/file?id=${backups.current.id}`}
														download
													>
														<DownloadSimple
															size={16}
															weight="bold"
															aria-hidden
														/>
														{t.downloadSave}
													</a>
												</div>
											</div>
										</li>
									) : null}
									{backups.backups.map((b) => (
										<li key={b.id} className="backup-item">
											<span className="backup-dot" aria-hidden="true" />
											<div className="backup-body">
												<div className="backup-head">
													<span className="backup-label">{t.backup}</span>
													{b.pinned ? (
														<span className="backup-pin">{t.pinned}</span>
													) : null}
													<time className="backup-time">
														{dateTime(Date.parse(b.modifiedAt ?? b.createdAt))}
													</time>
												</div>
												<p className="backup-facts">
													{b.summary?.rks != null ? (
														<strong>
															{fill(t.rks, { rks: b.summary.rks.toFixed(4) })}
														</strong>
													) : null}{" "}
													{saveFacts(b) || (b.summary ? "" : t.noDetails)}
												</p>
												{b.replacedAt ? (
													<p className="field-hint">
														{fill(t.replacedAt, {
															date: dateTime(Date.parse(b.replacedAt)),
														})}
													</p>
												) : null}
												<div className="backup-actions">
													<button
														className="btn btn-primary btn-sm"
														type="button"
														aria-expanded={
															askBackup?.id === b.id &&
															askBackup.action === "restore"
														}
														onClick={() =>
															setAskBackup(
																askBackup?.id === b.id &&
																	askBackup.action === "restore"
																	? undefined
																	: { id: b.id, action: "restore" },
															)
														}
													>
														{t.restore}
													</button>
													<a
														className="btn btn-ghost btn-sm"
														href={`/api/save-relay/backups/file?id=${b.id}`}
														download
													>
														<DownloadSimple
															size={16}
															weight="bold"
															aria-hidden
														/>
														{t.downloadSave}
													</a>
													<button
														className="btn btn-ghost btn-sm"
														type="button"
														disabled={
															Boolean(busy) ||
															(!b.pinned && pinned >= backups.keep)
														}
														title={
															!b.pinned && pinned >= backups.keep
																? fill(t.pinLimit, { keep: backups.keep })
																: undefined
														}
														aria-busy={busy === `pin:${b.id}` || undefined}
														onClick={() =>
															void backupCall(`pin:${b.id}`, {
																action: b.pinned ? "unpin" : "pin",
																id: b.id,
															})
														}
													>
														{b.pinned ? t.unpin : t.pin}
													</button>
													<button
														className="btn btn-danger btn-sm"
														type="button"
														aria-expanded={
															askBackup?.id === b.id &&
															askBackup.action === "delete"
														}
														onClick={() =>
															setAskBackup(
																askBackup?.id === b.id &&
																	askBackup.action === "delete"
																	? undefined
																	: { id: b.id, action: "delete" },
															)
														}
													>
														{t.delete}
													</button>
												</div>
												{askBackup?.id === b.id ? (
													<div className="tunnel-panel tunnel-confirm">
														<p>
															{askBackup.action === "restore"
																? t.restoreConfirm
																: t.deleteConfirm}
														</p>
														<div className="migrate-actions">
															<button
																className={`btn btn-sm ${askBackup.action === "delete" ? "btn-danger" : "btn-primary"}`}
																type="button"
																disabled={Boolean(busy)}
																aria-busy={
																	busy === `${askBackup.action}:${b.id}` ||
																	undefined
																}
																onClick={() =>
																	void backupCall(
																		`${askBackup.action}:${b.id}`,
																		{
																			action: askBackup.action,
																			id: b.id,
																		},
																	)
																}
															>
																{busy === `${askBackup.action}:${b.id}`
																	? askBackup.action === "restore"
																		? t.restoring
																		: t.deleting
																	: askBackup.action === "restore"
																		? t.restoreYes
																		: t.deleteYes}
															</button>
															<button
																className="btn btn-ghost btn-sm"
																type="button"
																onClick={() => setAskBackup(undefined)}
															>
																{t.cancel}
															</button>
														</div>
													</div>
												) : null}
											</div>
										</li>
									))}
								</ol>
								{!backups.backups.length ? (
									<p className="field-hint">{t.noBackups}</p>
								) : null}
								{backupNote ? (
									<p
										className={backupNote.ok ? "account-notice" : "bind-error"}
										role={backupNote.ok ? "status" : "alert"}
									>
										{backupNote.text}
									</p>
								) : null}
							</>
						)}
					</section>
				</div>

				<aside className="save-side">
					<section className="save-panel" aria-labelledby={`${ids}-setup`}>
						<h2 id={`${ids}-setup`}>{t.checklistTitle}</h2>
						<ol className="save-steps">
							{t.checklist.map((step) => (
								<li key={step}>{step}</li>
							))}
						</ol>
						<Link className="save-link" href="/save-guide" prefetch={false}>
							{t.checklistGuide}
						</Link>
					</section>
					<section className="save-panel" aria-labelledby={`${ids}-cert`}>
						<h2 id={`${ids}-cert`}>{t.certTitle}</h2>
						<p>{t.certBody}</p>
						<div className="migrate-actions">
							<a className="btn btn-ghost btn-sm" href={caUrl}>
								<LockSimple size={16} weight="bold" aria-hidden />
								{t.certDownload}
							</a>
							<Link
								className="btn btn-ghost btn-sm"
								href="/save-guide#certificate"
								prefetch={false}
							>
								{t.certHow}
							</Link>
						</div>
					</section>
					<section
						className="save-panel save-danger"
						aria-labelledby={`${ids}-signout`}
					>
						<h2 id={`${ids}-signout`}>{t.revokeTitle}</h2>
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
										className="btn btn-danger btn-sm"
										type="button"
										disabled={Boolean(busy)}
										aria-busy={busy === "signout" || undefined}
										onClick={() => void revoke()}
									>
										{busy === "signout" ? t.revoking : t.revokeYes}
									</button>
									<button
										className="btn btn-ghost btn-sm"
										type="button"
										disabled={busy === "signout"}
										onClick={() => setRevokeAsk(false)}
									>
										{t.cancel}
									</button>
								</div>
							</>
						) : (
							<button
								className="btn btn-danger btn-sm"
								type="button"
								onClick={() => {
									setRevokeAsk(true);
									setRevokeNote(undefined);
								}}
							>
								{t.revoke}
							</button>
						)}
					</section>
					<Link className="save-link" href="/account" prefetch={false}>
						{t.back}
					</Link>
				</aside>
			</div>
		</div>
	);
}
