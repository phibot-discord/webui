"use client";

import {
	type FormEvent,
	type ReactNode,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	ArrowCounterClockwise,
	ArrowsClockwise,
	BookOpenText,
	CaretLeft,
	Check,
	CheckCircle,
	Copy,
	DeviceMobile,
	DotsThree,
	DownloadSimple,
	LockSimple,
	PencilSimple,
	Plus,
	PushPin,
	QrCode,
	Timer,
	Trash,
	WarningCircle,
} from "@/components/icons";
import Link from "@/components/LocaleLink";
import { SegRadio } from "@/components/SegRadio";
import type { Messages } from "@/i18n/messages";
import { useI18n } from "@/i18n/provider";
import type { BackupDiff } from "@/lib/backup-diff";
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

type SaveSummary = {
	rks: number | null;
	challengeModeRank: number | null;
	gameVersion?: number | null;
	cleared?: number | null;
	fullCombo?: number | null;
	phi?: number | null;
};

type DiffState =
	| { status: "loading" }
	| { status: "failed" }
	| { status: "ok"; diff: BackupDiff };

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

type MenuItem = {
	label: string;
	icon: ReactNode;
	run: () => void;
	danger?: boolean;
};

const ITEM = '[role="menuitem"]';

const SKELETON_ROWS = ["first", "second", "third"];

function RowMenu({ label, items }: { label: string; items: MenuItem[] }) {
	const [open, setOpen] = useState(false);
	const box = useRef<HTMLDivElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		if (!open) return;
		box.current?.querySelector<HTMLButtonElement>(ITEM)?.focus();
		const away = (e: PointerEvent) => {
			if (!box.current?.contains(e.target as Node)) setOpen(false);
		};
		const keys = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				setOpen(false);
				trigger.current?.focus();
				return;
			}
			if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
			const all = [
				...(box.current?.querySelectorAll<HTMLButtonElement>(ITEM) ?? []),
			];
			const at = all.indexOf(document.activeElement as HTMLButtonElement);
			const step = e.key === "ArrowDown" ? 1 : -1;
			e.preventDefault();
			all[(at + step + all.length) % all.length]?.focus();
		};
		const left = (e: FocusEvent) => {
			if (!box.current?.contains(e.relatedTarget as Node | null))
				setOpen(false);
		};
		const root = box.current;
		document.addEventListener("pointerdown", away);
		document.addEventListener("keydown", keys);
		root?.addEventListener("focusout", left);
		return () => {
			document.removeEventListener("pointerdown", away);
			document.removeEventListener("keydown", keys);
			root?.removeEventListener("focusout", left);
		};
	}, [open]);

	return (
		<div className="tn-menu-wrap" ref={box}>
			<button
				ref={trigger}
				className="btn btn-quiet btn-icon btn-sm"
				type="button"
				aria-label={label}
				title={label}
				aria-haspopup="menu"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
			>
				<DotsThree size={20} weight="bold" aria-hidden />
			</button>
			{open ? (
				<div className="tn-menu" role="menu" aria-label={label}>
					{items.map((item) => (
						<button
							key={item.label}
							type="button"
							role="menuitem"
							className={item.danger ? "is-danger" : undefined}
							onClick={() => {
								setOpen(false);
								trigger.current?.focus();
								item.run();
							}}
						>
							{item.icon}
							{item.label}
						</button>
					))}
				</div>
			) : null}
		</div>
	);
}

function NoteLine({ note }: { note: Note }) {
	return (
		<p
			className={`tn-note ${note.ok ? "is-ok" : "is-err"}`}
			role={note.ok ? "status" : "alert"}
		>
			{note.ok ? (
				<CheckCircle size={16} weight="fill" aria-hidden />
			) : (
				<WarningCircle size={16} weight="fill" aria-hidden />
			)}
			<span>{note.text}</span>
		</p>
	);
}

function Confirm({
	text,
	yes,
	working,
	busy,
	disabled,
	danger,
	cancel,
	onYes,
	onNo,
	className,
	children,
}: {
	text: string;
	yes: string;
	working: string;
	busy: boolean;
	disabled: boolean;
	danger: boolean;
	cancel: string;
	onYes: () => void;
	onNo: () => void;
	className?: string;
	children?: ReactNode;
}) {
	const textId = useId();
	const no = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		no.current?.focus({ preventScroll: true });
	}, []);
	return (
		<div
			className={`tn-callout${danger ? "" : " is-safe"}${className ? ` ${className}` : ""}`}
		>
			<p id={textId}>{text}</p>
			{children}
			<div className="tn-btns">
				<button
					className={`btn btn-sm ${danger ? "btn-danger" : "btn-primary"}`}
					type="button"
					disabled={disabled}
					aria-busy={busy || undefined}
					aria-describedby={textId}
					onClick={onYes}
				>
					{busy ? working : yes}
				</button>
				<button
					ref={no}
					className="btn btn-ghost btn-sm"
					type="button"
					aria-describedby={textId}
					onClick={onNo}
				>
					{cancel}
				</button>
			</div>
		</div>
	);
}

function Skeleton({ rows, label }: { rows: number; label: string }) {
	return (
		<div className="tn-list" aria-busy="true">
			<p className="sr-only">{label}</p>
			{SKELETON_ROWS.slice(0, rows).map((row) => (
				<div key={row} className="tn-row tn-skel" aria-hidden="true">
					<i />
					<span>
						<b />
						<b />
					</span>
				</div>
			))}
		</div>
	);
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
	const [diffCache, setDiffCache] = useState<Record<string, DiffState>>({});
	const [revokeAsk, setRevokeAsk] = useState(false);
	const [revokeNote, setRevokeNote] = useState<Note>();
	const renameInput = useRef<HTMLInputElement>(null);
	const revokeButton = useRef<HTMLButtonElement>(null);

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

	const currentBackupId = backups?.current?.id ?? "";
	const restoreDiffId =
		askBackup?.action === "restore" ? askBackup.id : undefined;
	const restoreDiffKey = restoreDiffId
		? `${currentBackupId}:${restoreDiffId}`
		: undefined;
	const cachedRestoreDiff = restoreDiffKey
		? diffCache[restoreDiffKey]
		: undefined;

	useEffect(() => {
		if (!restoreDiffId || !restoreDiffKey || cachedRestoreDiff) return;
		let active = true;
		setDiffCache((prev) => ({
			...prev,
			[restoreDiffKey]: { status: "loading" },
		}));
		fetch(
			`/api/save-relay/backups/diff?id=${encodeURIComponent(restoreDiffId)}`,
		)
			.then(async (res) => {
				if (!res.ok) throw new Error(String(res.status));
				const data = (await res.json()) as { diff?: BackupDiff };
				if (!data.diff) throw new Error("missing");
				if (active) {
					setDiffCache((prev) => ({
						...prev,
						[restoreDiffKey]: { status: "ok", diff: data.diff! },
					}));
				}
			})
			.catch(() => {
				if (active) {
					setDiffCache((prev) => ({
						...prev,
						[restoreDiffKey]: { status: "failed" },
					}));
				}
			});
		return () => {
			active = false;
		};
	}, [restoreDiffId, restoreDiffKey, cachedRestoreDiff]);

	const renamingId = renaming?.id;
	useEffect(() => {
		if (renamingId) renameInput.current?.select();
	}, [renamingId]);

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

	const pinned = backups?.backups.filter((b) => b.pinned).length ?? 0;
	const leaseMs = (listing?.leaseMinutes ?? 43_200) * 60_000;
	const next = [...running].sort(
		(a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt),
	)[0];
	const lastSync = backups?.current
		? Date.parse(backups.current.modifiedAt ?? backups.current.createdAt)
		: null;
	const stateLabel = {
		active: t.stateActive,
		ending: t.stateEnding,
		new: t.stateNew,
		idle: t.stateIdle,
	};

	const back = (
		<Link className="tn-back" href="/account" prefetch={false}>
			<CaretLeft size={14} weight="bold" aria-hidden />
			{t.back}
		</Link>
	);

	if (!discord)
		return (
			<div className="tn">
				{back}
				<header className="tn-head">
					<div className="tn-head-text">
						<p className="save-eyebrow">{t.eyebrow}</p>
						<h1>{t.title}</h1>
					</div>
				</header>
				<NoteLine note={{ ok: false, text: t.discordOnly }} />
			</div>
		);

	function deviceRow(d: Device, i: number) {
		const ms = left(d);
		const ends = Date.parse(d.expiresAt);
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
		const share = Math.max(2, Math.min(100, (ms / leaseMs) * 100));
		const open = shown === d.id;
		const panel = `${ids}-profile-${i}`;
		return (
			<li key={d.id} className={`tn-row tn-device is-${state}`}>
				<span className="tn-device-icon" aria-hidden="true">
					<DeviceMobile size={20} />
				</span>
				<div className="tn-device-main">
					<p className="tn-device-title">
						<span className="tn-device-name">{d.device}</span>
						<span className={`tn-state is-${state}`}>{stateLabel[state]}</span>
					</p>
					<p className="tn-life">
						<span
							className="tn-life-bar"
							aria-hidden="true"
							title={fill(t.lifeLeft, {
								days: Math.max(0, Math.ceil(ms / 86_400_000)),
								total: leaseDays,
							})}
						>
							<i style={{ width: `${share}%` }} />
						</span>
						<span className="tn-dots">
							<span>
								{t.ends}{" "}
								<time dateTime={d.expiresAt} title={dateTime(ends)}>
									{relative(ends)}
								</time>
							</span>
							<span className="tn-dim">{date(ends)}</span>
							{renewable ? null : (
								<span className="tn-dim">
									{fill(t.renewFrom, { date: date(ends - renewWindow) })}
								</span>
							)}
						</span>
					</p>
					<dl className="tn-facts">
						<div>
							<dt>{t.lastUsed}</dt>
							<dd>
								{used === null ? (
									t.never
								) : (
									<time dateTime={d.lastUsedAt ?? ""} title={dateTime(used)}>
										{relative(used)}
									</time>
								)}
							</dd>
						</div>
						<div>
							<dt>{d.renewedAt ? t.renewedOn : t.made}</dt>
							<dd>{date(Date.parse(d.renewedAt ?? d.assignedAt))}</dd>
						</div>
						<div>
							<dt>{t.port}</dt>
							<dd>{d.port || "–"}</dd>
						</div>
					</dl>
				</div>
				<div className="tn-row-actions">
					{renewable ? (
						<button
							className="btn btn-primary btn-sm"
							type="button"
							disabled={Boolean(busy)}
							aria-busy={busy === `renew:${d.id}` || undefined}
							onClick={() => void change(d, "renew")}
						>
							<ArrowsClockwise size={16} weight="bold" aria-hidden />
							{busy === `renew:${d.id}`
								? t.renewing
								: fill(t.renew, { days: leaseDays })}
						</button>
					) : null}
					<button
						className="btn btn-ghost btn-sm"
						type="button"
						aria-expanded={open}
						aria-controls={open ? panel : undefined}
						onClick={() => setShown(open ? undefined : d.id)}
					>
						<QrCode size={16} aria-hidden />
						{t.setup}
					</button>
				</div>
				<RowMenu
					label={t.more}
					items={[
						{
							label: t.rename,
							icon: <PencilSimple size={16} aria-hidden />,
							run: () => {
								setConfirming(undefined);
								setRenaming({ id: d.id, name: d.device });
							},
						},
						{
							label: t.invalidate,
							icon: <Trash size={16} aria-hidden />,
							danger: true,
							run: () => {
								setRenaming(undefined);
								setConfirming(d.id);
							},
						},
					]}
				/>
				{renaming?.id === d.id ? (
					<form
						className="tn-extra tn-rename"
						onSubmit={(e) => {
							e.preventDefault();
							const next = renaming.name.trim();
							if (next && next !== d.device) void change(d, "rename", next);
							else setRenaming(undefined);
						}}
					>
						<label className="field field-col">
							<span className="field-label">{t.renameLabel}</span>
							<input
								ref={renameInput}
								autoComplete="off"
								maxLength={32}
								value={renaming.name}
								onChange={(e) =>
									setRenaming({ id: d.id, name: e.target.value })
								}
								onKeyDown={(e) => {
									if (e.key === "Escape") setRenaming(undefined);
								}}
							/>
						</label>
						<div className="tn-btns">
							<button
								className="btn btn-primary btn-sm"
								type="submit"
								disabled={Boolean(busy) || !renaming.name.trim()}
								aria-busy={busy === `rename:${d.id}` || undefined}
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
					<Confirm
						className="tn-extra"
						text={fill(t.invalidateConfirm, { device: d.device })}
						yes={t.invalidateYes}
						working={t.invalidating}
						busy={busy === `revoke:${d.id}`}
						disabled={Boolean(busy)}
						danger
						cancel={t.cancel}
						onYes={() => void change(d, "revoke")}
						onNo={() => setConfirming(undefined)}
					/>
				) : null}
				{n ? (
					<div className="tn-extra">
						<NoteLine note={n} />
					</div>
				) : null}
				{open ? (
					<div className="tn-extra tn-profile" id={panel}>
						{/* biome-ignore lint/performance/noImgElement: a data URL made for this request */}
						<img
							src={d.qr}
							alt={fill(t.qrAlt, { device: d.device })}
							width={320}
							height={320}
						/>
						<div className="tn-profile-text">
							<p>{t.setupHow}</p>
							<div className="tn-btns">
								<a
									className="btn btn-ghost btn-sm"
									download="phibot-save.conf"
									href={`/api/save-relay/devices/file?id=${encodeURIComponent(d.id)}`}
								>
									<DownloadSimple size={16} weight="bold" aria-hidden />
									{t.download}
								</a>
								<button
									className="btn btn-ghost btn-sm"
									type="button"
									onClick={() => void copy(d)}
								>
									{copied === d.id ? (
										<Check size={16} weight="bold" aria-hidden />
									) : (
										<Copy size={16} aria-hidden />
									)}
									{copied === d.id ? t.copied : t.copy}
								</button>
							</div>
							<p className="tn-private">
								<LockSimple size={14} weight="bold" aria-hidden />
								{t.keepPrivate}
							</p>
						</div>
					</div>
				) : null}
			</li>
		);
	}

	function saveRow(f: SaveFile, b?: Backup) {
		const at = Date.parse(f.modifiedAt ?? f.createdAt);
		const asking = b && askBackup?.id === b.id ? askBackup.action : undefined;
		const rank = challenge(f.summary?.challengeModeRank ?? null);
		const pinBlocked = Boolean(
			b && !b.pinned && pinned >= (backups?.keep ?? 1),
		);
		return (
			<li key={f.id} className={`tn-row tn-save${b ? "" : " is-current"}`}>
				<span className="tn-save-dot" aria-hidden="true" />
				<div className="tn-save-main">
					<p className="tn-save-title">
						<span className="tn-save-label">{b ? t.backup : t.current}</span>
						{b?.pinned ? (
							<span className="tn-chip">
								<PushPin size={12} weight="fill" aria-hidden />
								{t.pinned}
							</span>
						) : null}
						<time className="tn-dim" dateTime={f.modifiedAt ?? f.createdAt}>
							{dateTime(at)}
						</time>
					</p>
					<p className="tn-save-facts tn-dots">
						{f.summary?.rks != null ? (
							<strong>{fill(t.rks, { rks: f.summary.rks.toFixed(4) })}</strong>
						) : null}
						{rank ? <span>{fill(t.challenge, { rank })}</span> : null}
						{f.summary?.cleared != null &&
						f.summary.fullCombo != null &&
						f.summary.phi != null ? (
							<span>
								{fill(t.tallies, {
									cleared: f.summary.cleared,
									fc: f.summary.fullCombo,
									phi: f.summary.phi,
								})}
							</span>
						) : null}
						{f.summary?.gameVersion ? (
							<span>{fill(t.gameVer, { ver: f.summary.gameVersion })}</span>
						) : null}
						{f.size ? (
							<span>
								{fill(t.size, { size: Math.max(1, Math.round(f.size / 1024)) })}
							</span>
						) : null}
						{b?.replacedAt ? (
							<span>
								{fill(t.replacedAt, {
									date: dateTime(Date.parse(b.replacedAt)),
								})}
							</span>
						) : null}
						{f.summary ? null : <span>{t.noDetails}</span>}
					</p>
				</div>
				<div className="tn-row-actions">
					{b ? (
						<button
							className="btn btn-ghost btn-sm"
							type="button"
							aria-expanded={asking === "restore"}
							onClick={() =>
								setAskBackup(
									asking === "restore"
										? undefined
										: { id: b.id, action: "restore" },
								)
							}
						>
							<ArrowCounterClockwise size={16} weight="bold" aria-hidden />
							{t.restore}
						</button>
					) : null}
					<a
						className="btn btn-ghost btn-sm"
						href={`/api/save-relay/backups/file?id=${f.id}`}
						download
					>
						<DownloadSimple size={16} weight="bold" aria-hidden />
						{t.downloadSave}
					</a>
				</div>
				{b ? (
					<RowMenu
						label={t.more}
						items={[
							{
								label: b.pinned ? t.unpin : t.pin,
								icon: <PushPin size={16} aria-hidden />,
								run: () => {
									if (pinBlocked)
										setBackupNote({
											ok: false,
											text: fill(t.pinLimit, { keep: backups?.keep ?? 1 }),
										});
									else if (!busy)
										void backupCall(`pin:${b.id}`, {
											action: b.pinned ? "unpin" : "pin",
											id: b.id,
										});
								},
							},
							{
								label: t.delete,
								icon: <Trash size={16} aria-hidden />,
								danger: true,
								run: () => setAskBackup({ id: b.id, action: "delete" }),
							},
						]}
					/>
				) : (
					<span className="tn-menu-gap" aria-hidden="true" />
				)}
				{b && asking ? (
					<Confirm
						key={asking}
						className="tn-extra"
						text={asking === "restore" ? t.restoreConfirm : t.deleteConfirm}
						yes={asking === "restore" ? t.restoreYes : t.deleteYes}
						working={asking === "restore" ? t.restoring : t.deleting}
						busy={busy === `${asking}:${b.id}`}
						disabled={Boolean(busy)}
						danger={asking === "delete"}
						cancel={t.cancel}
						onYes={() =>
							void backupCall(`${asking}:${b.id}`, { action: asking, id: b.id })
						}
						onNo={() => setAskBackup(undefined)}
					>
						{asking === "restore" ? (
							<div className="tn-diff" aria-live="polite">
								{!cachedRestoreDiff ||
								cachedRestoreDiff.status === "loading" ? (
									<p className="tn-diff-meta">{t.diffLoading}</p>
								) : cachedRestoreDiff.status === "failed" ? (
									<p className="tn-diff-meta">{t.diffFailed}</p>
								) : cachedRestoreDiff.diff.same ? (
									<p className="tn-diff-meta">{t.diffSame}</p>
								) : (
									<>
										<p className="tn-diff-meta">
											{fill(t.diffSummary, {
												better:
													cachedRestoreDiff.diff.gains +
													cachedRestoreDiff.diff.added,
												worse:
													cachedRestoreDiff.diff.losses +
													cachedRestoreDiff.diff.removed,
											})}
										</p>
										<ul className="tn-diff-list">
											{cachedRestoreDiff.diff.changes.map((c) => (
												<li
													key={`${c.id}:${c.rank}`}
													className={`tn-diff-row is-${c.kind}`}
												>
													<span className="tn-diff-song">
														{c.song}{" "}
														<span className={`lvl-tag lvl-${c.rank}`}>
															{c.rank}
														</span>
													</span>
													<span className="tn-diff-acc">
														{c.currentAcc != null
															? `${c.currentAcc.toFixed(2)}%`
															: "—"}
														{" → "}
														{c.backupAcc != null
															? `${c.backupAcc.toFixed(2)}%`
															: "—"}
													</span>
													<span className="tn-diff-kind">
														{c.kind === "gain"
															? t.diffGain
															: c.kind === "loss"
																? t.diffLoss
																: c.kind === "added"
																	? t.diffAdded
																	: t.diffRemoved}
													</span>
												</li>
											))}
										</ul>
										{cachedRestoreDiff.diff.totalChanges >
										cachedRestoreDiff.diff.changes.length ? (
											<p className="tn-diff-meta">
												{fill(t.diffMore, {
													shown: cachedRestoreDiff.diff.changes.length,
													total: cachedRestoreDiff.diff.totalChanges,
												})}
											</p>
										) : null}
									</>
								)}
							</div>
						) : null}
					</Confirm>
				) : null}
			</li>
		);
	}

	const setup = (
		<aside className="tn-setup" aria-labelledby={`${ids}-setup`}>
			<h2 id={`${ids}-setup`}>{t.checklistTitle}</h2>
			<ol className="save-steps">
				{t.checklist.map((step) => (
					<li key={step}>{step}</li>
				))}
			</ol>
			<Link className="save-link" href="/save-guide" prefetch={false}>
				{t.checklistGuide}
			</Link>
			<div className="tn-cert">
				<h3>{t.certTitle}</h3>
				<p>{t.certBody}</p>
				<div className="tn-btns">
					<a className="btn btn-ghost btn-sm" href={caUrl}>
						<LockSimple size={16} weight="bold" aria-hidden />
						{t.certDownload}
					</a>
					<Link
						className="save-link"
						href="/save-guide#certificate"
						prefetch={false}
					>
						{t.certHow}
					</Link>
				</div>
			</div>
		</aside>
	);
	return (
		<div className="tn">
			{back}
			<header className="tn-head">
				<div className="tn-head-text">
					<p className="save-eyebrow">{t.eyebrow}</p>
					<h1>{t.title}</h1>
					<p className="lede">
						{fill(t.lede, { days: leaseDays, renew: renewDays })}
					</p>
				</div>
				<Link className="btn btn-ghost" href="/save-guide" prefetch={false}>
					<BookOpenText size={18} aria-hidden />
					{t.guide}
				</Link>
			</header>

			{ending.length ? (
				<div className="tn-alert" role="status">
					<Timer size={22} weight="bold" aria-hidden />
					<div className="tn-alert-text">
						<p className="tn-alert-title">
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

			<dl className="tn-overview">
				<div>
					<dt>{t.statSync}</dt>
					<dd>
						{lastSync
							? relative(lastSync)
							: backups === undefined
								? "–"
								: t.statNone}
						{lastSync ? (
							<span className="tn-sub">{dateTime(lastSync)}</span>
						) : null}
					</dd>
				</div>
				<div>
					<dt>{t.statDevices}</dt>
					<dd>
						{listing ? running.length : "–"}
						<span className="tn-of"> / {listing?.max ?? 5}</span>
					</dd>
				</div>
				<div>
					<dt>{t.statNext}</dt>
					<dd>
						{next
							? relative(Date.parse(next.expiresAt))
							: listing
								? t.statNone
								: "–"}
						{next ? <span className="tn-sub">{next.device}</span> : null}
					</dd>
				</div>
				<div>
					<dt>{t.statBackups}</dt>
					<dd>
						{backups
							? fill(t.statBackupsValue, { count: backups.backups.length })
							: backups === undefined
								? "–"
								: t.statNone}
						{pinned ? (
							<span className="tn-sub">
								{fill(t.statPinned, { count: pinned })}
							</span>
						) : null}
					</dd>
				</div>
			</dl>

			<div className="tn-layout">
				<section
					className="tn-section tn-devices"
					aria-labelledby={`${ids}-devices`}
				>
					<div className="tn-section-head">
						<h2 id={`${ids}-devices`}>{t.devicesTitle}</h2>
						{listing ? (
							<span className="tn-count">
								{fill(t.count, { count: running.length, max: listing.max })}
							</span>
						) : null}
					</div>
					{loadError ? (
						<div className="tn-list tn-state-box">
							<NoteLine note={{ ok: false, text: loadError }} />
						</div>
					) : !listing ? (
						<Skeleton rows={1} label={t.loading} />
					) : (
						<ul className="tn-list">
							{running.length ? null : (
								<li className="tn-row tn-empty">{t.none}</li>
							)}
							{running.map(deviceRow)}
							{running.length < listing.max ? (
								<li className="tn-row tn-add">
									<span className="tn-add-icon" aria-hidden="true">
										<Plus size={18} weight="bold" />
									</span>
									<form
										className="tn-add-form"
										aria-labelledby={`${ids}-add`}
										onSubmit={(e) => void create(e)}
									>
										<h3 id={`${ids}-add`}>
											{running.length ? t.addCta : t.addTitle}
										</h3>
										<p className="tn-dim">{t.addBody}</p>
										<div className="tn-add-fields">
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
											<button
												className="btn btn-primary"
												type="submit"
												disabled={Boolean(busy) || !name.trim()}
												aria-busy={busy === "create" || undefined}
											>
												{busy === "create" ? t.creating : t.create}
											</button>
										</div>
										{createError ? (
											<NoteLine note={{ ok: false, text: createError }} />
										) : null}
									</form>
								</li>
							) : (
								<li className="tn-row tn-empty">
									{fill(t.limit, { max: listing.max })}
								</li>
							)}
						</ul>
					)}
				</section>

				<section
					className="tn-section tn-backups"
					aria-labelledby={`${ids}-backups`}
				>
					<div className="tn-section-head">
						<h2 id={`${ids}-backups`}>{t.backupsTitle}</h2>
						<p className="tn-section-lede">{t.backupsBody}</p>
					</div>
					{backups === undefined ? (
						loadError ? (
							<p className="tn-list tn-blank">{t.unavailable}</p>
						) : (
							<Skeleton rows={1} label={t.loading} />
						)
					) : backups === null ||
						(!backups.current && !backups.backups.length) ? (
						<p className="tn-list tn-blank">{t.noSave}</p>
					) : (
						<>
							<ol className="tn-list tn-saves">
								{backups.current ? saveRow(backups.current) : null}
								{backups.backups.map((b) => saveRow(b, b))}
								{backups.backups.length ? null : (
									<li className="tn-row tn-save is-empty">
										<span className="tn-save-dot" aria-hidden="true" />
										<p className="tn-save-main tn-dim">{t.noBackups}</p>
									</li>
								)}
							</ol>
							{backupNote ? <NoteLine note={backupNote} /> : null}
							<div className="tn-keep">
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
							</div>
						</>
					)}
				</section>

				<section className="tn-danger" aria-labelledby={`${ids}-signout`}>
					<div className="tn-danger-text">
						<h2 id={`${ids}-signout`}>{t.revokeTitle}</h2>
						<p>{t.revokeBody}</p>
					</div>
					{revokeAsk ? (
						<Confirm
							className="tn-danger-confirm"
							text={t.revokeConfirm}
							yes={t.revokeYes}
							working={t.revoking}
							busy={busy === "signout"}
							disabled={Boolean(busy)}
							danger
							cancel={t.cancel}
							onYes={() => void revoke()}
							onNo={() => {
								setRevokeAsk(false);
								requestAnimationFrame(() => revokeButton.current?.focus());
							}}
						/>
					) : (
						<button
							ref={revokeButton}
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
					{revokeNote ? <NoteLine note={revokeNote} /> : null}
				</section>

				{setup}
			</div>
		</div>
	);
}
