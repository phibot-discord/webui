"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
	ChartSearch,
	inGameCatalog,
	useChartCatalog,
} from "@/components/ChartSearch";
import {
	ArrowCounterClockwise,
	Trash,
	UploadSimple,
	WarningCircle,
} from "@/components/icons";
import { useRouteNavigation } from "@/components/RouteNavigation";
import { SegRadio } from "@/components/SegRadio";
import { Announce, useHydrated } from "@/components/Tool";
import { useI18n } from "@/i18n/provider";
import {
	type ChartLevel,
	type ChartSummary,
	findChart,
} from "@/lib/chart-catalog";
import { readLocal, writeLocal } from "@/lib/local-store";
import { localePath } from "@/lib/locale-path";
import {
	DEFAULT_MANUAL_ORDER,
	MANUAL_ORDER_KEY,
	type ManualOrder,
	orderByConstant,
	parseManualOrder,
} from "@/lib/manual-order";
import {
	applyImport,
	IMPORT_MAX_BYTES,
	IMPORT_MAX_ROWS,
	type ImportError,
	type ImportRecord,
	type ImportSummary,
	type ParsedRecords,
	parseRecordsFile,
	planImport,
	rowFields,
} from "@/lib/records-import";
import { persistCardReload } from "@/lib/save-refresh";
import type { LevelKind } from "@/phi/lib/const";
import {
	chartRks,
	editedRow,
	estimateScore,
	MANUAL_CHALLENGE_MAX_SUM,
	MANUAL_CHALLENGE_MIN_SUM,
	MANUAL_INTRO_MAX,
	MANUAL_MAX_RECORDS,
	MANUAL_NAME_MAX,
	type ManualRecord,
	type ManualSaveData,
	manualRecordKey,
	parseAcc,
	rankingScoreOf,
	recordBeats,
	roundAcc,
	SAVE_EDITS_MAX,
	type SyncedRecord,
	validChallengeRank,
	validScore,
} from "@/phi/lib/manual-score";

const FILTER_LEVELS = ["ALL", "EZ", "HD", "IN", "AT"] as const;
type FilterLevel = (typeof FILTER_LEVELS)[number];

type Row = {
	key: string;
	id: string;
	rank: ChartLevel;
	acc: string;
	score: string;
	fc: boolean;
	song?: string;
	difficulty?: number;
};

type Field = "acc" | "score";

type EditStatus = "added" | "same" | "edited" | "lower";

function parseScore(raw: string): number | undefined | null {
	if (raw === "") return null;
	if (!/^\d{1,7}$/.test(raw)) return;
	const n = Number(raw);
	if (n === 0) return null;
	return validScore(n) ? n : undefined;
}

function rowFrom(rec: ManualRecord, known?: SyncedRecord): Row {
	const acc = roundAcc(rec.acc);
	return {
		key: manualRecordKey(rec.id, rec.rank),
		id: rec.id,
		rank: rec.rank,
		acc: String(acc),
		score: rec.score != null ? String(rec.score) : "",
		fc: rec.fc === true || acc >= 100,
		...(known?.song ? { song: known.song } : {}),
		...(known ? { difficulty: known.difficulty } : {}),
	};
}

function rowsFrom(records: ManualRecord[]): Row[] {
	return records.map((rec) => rowFrom(rec));
}

function editRows(synced: SyncedRecord[], edits: ManualRecord[]): Row[] {
	const byKey = new Map(edits.map((e) => [manualRecordKey(e.id, e.rank), e]));
	const rows = synced.map((rec) => {
		const key = manualRecordKey(rec.id, rec.rank);
		const edit = byKey.get(key);
		byKey.delete(key);
		return rowFrom(edit ?? rec, rec);
	});
	return [...rowsFrom([...byKey.values()]), ...rows];
}

function editStatus(
	base: ManualRecord | undefined,
	acc: number,
	score: number | null,
	fc: boolean,
): EditStatus {
	if (!base) return "added";
	const next = editedRow({ acc, score: score ?? undefined, fc });
	const prev = { acc: base.acc, score: base.score ?? 0, fc: base.fc === true };
	if (
		Math.abs(acc - roundAcc(base.acc)) < 1e-6 &&
		next.score === prev.score &&
		next.fc === prev.fc
	) {
		return "same";
	}
	return recordBeats(next, prev) ? "edited" : "lower";
}

function fieldOf(
	root: HTMLElement | null,
	key: string,
	field: string,
): HTMLElement | null {
	return (
		root?.querySelector<HTMLElement>(
			`[data-row="${CSS.escape(key)}"][data-field="${field}"]`,
		) ?? null
	);
}

export function ManualScores({
	initial,
	defaultName,
	avatars = [],
	synced,
	edits,
}: {
	initial: ManualSaveData | null;
	defaultName: string;
	avatars?: readonly string[];
	synced?: SyncedRecord[];
	edits?: ManualRecord[];
}) {
	const { m, locale } = useI18n();
	const t = m.manual;
	const editMode = synced !== undefined;
	const syncedMap = useMemo(
		() =>
			synced
				? new Map(synced.map((r) => [manualRecordKey(r.id, r.rank), r]))
				: undefined,
		[synced],
	);
	const hadEdits = Boolean(edits?.length);
	const router = useRouter();
	const nav = useRouteNavigation();
	const catalog = useChartCatalog();
	const ids = useId();
	const addLabelId = `${ids}-add`;
	const importHintId = `${ids}-import-hint`;
	const importTitleId = `${ids}-import-title`;
	const listRef = useRef<HTMLUListElement>(null);
	const searchRef = useRef<HTMLDivElement>(null);
	const clearRef = useRef<HTMLButtonElement>(null);
	const keepRef = useRef<HTMLButtonElement>(null);
	const fileRef = useRef<HTMLInputElement>(null);
	const applyRef = useRef<HTMLButtonElement>(null);
	const cancelRef = useRef<HTMLButtonElement>(null);
	const saveRef = useRef<HTMLButtonElement>(null);
	const focusNext = useRef<
		{ key: string; field: string } | "search" | "save" | undefined
	>(undefined);
	const [name, setName] = useState(initial?.playerId || defaultName);
	const [challengeColor, setChallengeColor] = useState(() =>
		initial?.challengeModeRank
			? Math.floor(initial.challengeModeRank / 100)
			: 0,
	);
	const [challengeSum, setChallengeSum] = useState(() =>
		initial?.challengeModeRank ? String(initial.challengeModeRank % 100) : "",
	);
	const [avatar, setAvatar] = useState(initial?.avatar ?? "");
	const [selfIntro, setSelfIntro] = useState(initial?.selfIntro ?? "");
	const [filterText, setFilterText] = useState("");
	const [filterLevel, setFilterLevel] = useState<FilterLevel>("ALL");
	const [rows, setRows] = useState<Row[]>(() =>
		synced ? editRows(synced, edits ?? []) : rowsFrom(initial?.records ?? []),
	);
	const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
	const [submitted, setSubmitted] = useState(false);
	const [pending, setPending] = useState<"save" | "clear" | undefined>();
	const [confirmClear, setConfirmClear] = useState<boolean | "back">(false);
	const [error, setError] = useState<string>();
	const [said, setSaid] = useState("");
	const [preview, setPreview] = useState<
		{ file: string; parsed: ParsedRecords; summary: ImportSummary } | undefined
	>();
	const [importError, setImportError] = useState<ImportError | undefined>();
	const [importNote, setImportNote] = useState("");
	const hydrated = useHydrated();
	const [pickedOrder, setPickedOrder] = useState<ManualOrder>();
	const storedOrder = useMemo(
		() =>
			hydrated ? parseManualOrder(readLocal(MANUAL_ORDER_KEY)) : undefined,
		[hydrated],
	);
	const order = pickedOrder ?? storedOrder ?? DEFAULT_MANUAL_ORDER;

	const list = catalog.status === "ready" ? catalog.list : undefined;
	const loading = catalog.status === "loading" && rows.length > 0;

	const parsed = useMemo(
		() =>
			rows.map((row, index) => {
				const hit = list ? findChart(list, row) : undefined;
				const song = hit?.song.song ?? row.song ?? row.id.replace(/\.0$/, "");
				const difficulty = hit?.difficulty ?? row.difficulty;
				const acc = parseAcc(row.acc);
				const score = parseScore(row.score);
				const fc = row.fc || acc === 100;
				const base = syncedMap?.get(row.key);
				const status =
					syncedMap && acc != null && score !== undefined
						? editStatus(base, acc, score, fc)
						: undefined;
				return {
					row,
					index,
					song,
					difficulty,
					chart: `${song} ${row.rank}${difficulty != null ? ` ${difficulty.toFixed(1)}` : ""}`,
					acc,
					score,
					fc,
					rks:
						acc != null && difficulty != null
							? chartRks(acc, difficulty)
							: undefined,
					estimated: acc != null ? estimateScore(acc, fc) : undefined,
					accError:
						acc != null
							? undefined
							: row.acc === ""
								? t.accRequired
								: t.accInvalid,
					scoreError: score === undefined ? t.scoreInvalid : undefined,
					base,
					status,
					lowerError: status === "lower" ? t.editLower : undefined,
				};
			}),
		[rows, list, t, syncedMap],
	);
	const editCount = parsed.filter(
		(p) => p.status === "added" || p.status === "edited",
	).length;
	const sorted = useMemo(
		() =>
			orderByConstant(
				parsed,
				(p) => ({ song: p.song, rank: p.row.rank, difficulty: p.difficulty }),
				order,
				locale,
			),
		[parsed, order, locale],
	);
	const displayed = useMemo(() => {
		const needle = filterText.trim().toLowerCase();
		if (!needle && filterLevel === "ALL") return sorted;
		return sorted.filter((p) => {
			if (filterLevel !== "ALL" && p.row.rank !== filterLevel) return false;
			if (!needle) return true;
			return (
				p.song.toLowerCase().includes(needle) ||
				p.row.id.toLowerCase().includes(needle)
			);
		});
	}, [sorted, filterText, filterLevel]);
	const challengeRank = useMemo(() => {
		if (challengeColor < 1 || challengeColor > 5) return 0;
		const sum = Number.parseInt(challengeSum, 10);
		if (
			!Number.isInteger(sum) ||
			sum < MANUAL_CHALLENGE_MIN_SUM ||
			sum > MANUAL_CHALLENGE_MAX_SUM
		) {
			return 0;
		}
		const rank = challengeColor * 100 + sum;
		return validChallengeRank(rank) ? rank : 0;
	}, [challengeColor, challengeSum]);
	const allValid = parsed.every(
		(p) => !p.accError && !p.scoreError && !p.lowerError,
	);
	const rks = parsed.every((p) => p.difficulty != null)
		? rankingScoreOf(
				parsed.flatMap((p) =>
					p.acc != null && p.rks != null ? [{ acc: p.acc, rks: p.rks }] : [],
				),
			)
		: undefined;
	const full = editMode
		? editCount >= SAVE_EDITS_MAX
		: rows.length >= MANUAL_MAX_RECORDS;
	const importMax = editMode
		? rows.length + Math.max(0, SAVE_EDITS_MAX - editCount)
		: MANUAL_MAX_RECORDS;

	useEffect(() => {
		const next = focusNext.current;
		if (!next) return;
		focusNext.current = undefined;
		if (next === "search") {
			searchRef.current?.querySelector<HTMLInputElement>("input")?.focus();
		} else if (next === "save") {
			saveRef.current?.focus();
		} else {
			fieldOf(listRef.current, next.key, next.field)?.focus();
		}
	});

	useEffect(() => {
		if (confirmClear === true) keepRef.current?.focus();
		if (confirmClear === "back") clearRef.current?.focus();
	}, [confirmClear]);

	useEffect(() => {
		if (!preview) return;
		const apply = applyRef.current;
		if (apply && !apply.disabled) apply.focus();
		else cancelRef.current?.focus();
	}, [preview]);

	function known(id: string, rank: LevelKind) {
		return list !== undefined && findChart(list, { id, rank }) !== undefined;
	}

	function rowOf(rec: ImportRecord): Row {
		const hit = list ? findChart(list, rec) : undefined;
		return {
			key: manualRecordKey(rec.id, rec.rank),
			id: rec.id,
			rank: rec.rank,
			song: hit?.song.song,
			difficulty: hit?.difficulty,
			...rowFields(rec),
		};
	}

	async function pickFile(file: File | undefined) {
		if (!file || !list) return;
		setPreview(undefined);
		setImportError(undefined);
		setImportNote("");
		if (file.size > IMPORT_MAX_BYTES) {
			setImportError("too_large");
			return;
		}
		let text: string;
		try {
			text = await file.text();
		} catch {
			setImportError("unreadable");
			return;
		}
		const result = parseRecordsFile(text);
		if (!result.ok) {
			setImportError(result.error);
			return;
		}
		const parsedFile: ParsedRecords = {
			records: result.records,
			invalid: result.invalid,
		};
		setPreview({
			file: file.name,
			parsed: parsedFile,
			summary: planImport(rows, parsedFile, known, importMax).summary,
		});
	}

	function applyPreview() {
		if (!preview || pending) return;
		const plan = planImport(rows, preview.parsed, known, importMax);
		setRows(applyImport(rows, plan, rowOf));
		setPreview(undefined);
		setImportNote(
			t.importApplied
				.replaceAll("{added}", String(plan.summary.added))
				.replaceAll("{improved}", String(plan.summary.improved)),
		);
		focusNext.current = "save";
	}

	function add(song: ChartSummary, rank: ChartLevel) {
		const cell = song.charts[rank];
		if (!cell || full) return;
		const key = manualRecordKey(song.id, rank);
		if (rows.some((r) => r.key === key)) return;
		setRows((prev) => [
			{
				key,
				id: song.id,
				rank,
				song: song.song,
				difficulty: cell[0],
				acc: "",
				score: "",
				fc: false,
			},
			...prev,
		]);
		focusNext.current = { key, field: "acc" };
		setSaid(
			t.added.replaceAll(
				"{chart}",
				`${song.song} ${rank} ${cell[0].toFixed(1)}`,
			),
		);
	}

	function remove(key: string) {
		const at = sorted.findIndex((p) => p.row.key === key);
		const gone = sorted[at];
		if (!gone) return;
		const after = sorted[at + 1] ?? sorted[at - 1];
		setRows((prev) => prev.filter((r) => r.key !== key));
		focusNext.current = after
			? { key: after.row.key, field: "remove" }
			: "search";
		setSaid(t.removed.replaceAll("{chart}", gone.chart));
	}

	function revert(key: string) {
		const p = parsed.find((x) => x.row.key === key);
		if (!p?.base) return;
		patch(key, rowFrom(p.base, p.base));
		setSaid(t.reverted.replaceAll("{chart}", p.chart));
	}

	function pickOrder(next: ManualOrder) {
		setPickedOrder(next);
		writeLocal(MANUAL_ORDER_KEY, next);
	}

	function patch(key: string, next: Partial<Row>) {
		setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...next } : r)));
	}

	function touch(key: string, field: Field) {
		setTouched((prev) => {
			const id = `${key}:${field}`;
			if (prev.has(id)) return prev;
			const next = new Set(prev);
			next.add(id);
			return next;
		});
	}

	async function save() {
		if (pending) return;
		if (!allValid) {
			setSubmitted(true);
			const bad = sorted.find(
				(p) => p.accError || p.scoreError || p.lowerError,
			);
			if (bad) {
				const field = bad.scoreError ? "score" : "acc";
				const visible = displayed.some((p) => p.row.key === bad.row.key);
				if (!visible) {
					setFilterText("");
					setFilterLevel("ALL");
					focusNext.current = { key: bad.row.key, field };
				} else {
					fieldOf(listRef.current, bad.row.key, field)?.focus();
				}
			}
			return;
		}
		setPending("save");
		setError(undefined);
		if (editMode) {
			await saveEdits();
			return;
		}
		try {
			const records = parsed.map((p) => ({
				id: p.row.id,
				rank: p.row.rank,
				acc: p.acc,
				score: p.score ?? undefined,
				fc: p.fc || undefined,
			}));
			const res = await fetch("/api/manual", {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					playerId: name,
					records,
					challengeModeRank: challengeRank,
					avatar: avatar || undefined,
					selfIntro: selfIntro.trim() || undefined,
				}),
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as { error?: string };
				setError(data.error || t.saveFailed);
				return;
			}
			persistCardReload();
			const next = localePath("/me/b30", locale);
			if (!nav?.go(next)) router.push(next);
		} catch {
			setError(t.saveFailed);
		} finally {
			setPending(undefined);
		}
	}

	async function saveEdits() {
		try {
			const records = parsed
				.filter((p) => p.status === "added" || p.status === "edited")
				.map((p) => ({
					id: p.row.id,
					rank: p.row.rank,
					acc: p.acc,
					score: p.score ?? undefined,
					fc: p.fc || undefined,
				}));
			const res = await fetch("/api/me/edits", {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ records }),
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as { error?: string };
				setError(data.error || t.saveFailed);
				return;
			}
			persistCardReload();
			const next = localePath("/me/b30", locale);
			if (!nav?.go(next)) router.push(next);
		} catch {
			setError(t.saveFailed);
		} finally {
			setPending(undefined);
		}
	}

	const reasons = preview
		? (
				[
					[preview.summary.unknown, t.importUnknown],
					[preview.summary.invalid, t.importInvalid],
					[preview.summary.repeated, t.importRepeated],
					[preview.summary.full, t.importFull],
				] as const
			).filter(([n]) => n > 0)
		: [];
	const skipped = reasons.reduce((sum, [n]) => sum + n, 0);
	const changes = preview
		? preview.summary.added + preview.summary.improved
		: 0;

	async function clear() {
		if (pending) return;
		setPending("clear");
		setError(undefined);
		try {
			const res = await fetch(editMode ? "/api/me/edits" : "/api/manual", {
				method: "DELETE",
			});
			if (!res.ok) {
				setError(t.clearFailed);
				setConfirmClear("back");
				return;
			}
			persistCardReload();
			const next = localePath(editMode ? "/me/b30" : "/me", locale);
			if (!nav?.go(next)) router.push(next);
		} catch {
			setError(t.clearFailed);
			setConfirmClear("back");
		} finally {
			setPending(undefined);
		}
	}

	return (
		<>
			<h1>{editMode ? t.editTitle : t.title}</h1>
			<p className="lede">{editMode ? t.editLede : t.lede}</p>
			<p className="manual-notice">{editMode ? t.editNotice : t.notice}</p>

			<div className="manual-head">
				{editMode ? null : (
					<label className="field field-col">
						<span className="field-label">{t.playerName}</span>
						<input
							type="text"
							autoComplete="off"
							maxLength={MANUAL_NAME_MAX}
							value={name}
							placeholder={t.playerNamePlaceholder}
							onChange={(e) => setName(e.target.value)}
						/>
					</label>
				)}
				<div className="field field-col" ref={searchRef}>
					<span className="field-label" id={addLabelId}>
						{t.addChart}
					</span>
					<ChartSearch
						catalog={inGameCatalog(catalog)}
						placeholder={t.searchPlaceholder}
						onPick={add}
						labelledBy={addLabelId}
						disabled={full}
						isTaken={(song, rank) =>
							rows.some((r) => r.key === manualRecordKey(song.id, rank))
						}
					/>
					{full ? (
						<span className="field-hint">
							{editMode
								? t.editFull.replaceAll("{n}", String(SAVE_EDITS_MAX))
								: t.full.replaceAll("{n}", String(MANUAL_MAX_RECORDS))}
						</span>
					) : null}
				</div>
			</div>

			{editMode ? null : (
				<details
					className="manual-profile"
					open={Boolean(
						initial?.challengeModeRank || initial?.avatar || initial?.selfIntro,
					)}
				>
					<summary>{t.profileTitle}</summary>
					<div className="manual-profile-grid">
						<label className="field field-col">
							<span className="field-label">{t.challengeColor}</span>
							<select
								className="input"
								value={String(challengeColor)}
								onChange={(e) => {
									const next = Number(e.target.value);
									setChallengeColor(next);
									if (next > 0 && !challengeSum) setChallengeSum("45");
								}}
							>
								<option value="0">{t.challengeNone}</option>
								{[1, 2, 3, 4, 5].map((tier) => (
									<option key={tier} value={String(tier)}>
										{m.compare.challengeColors[tier]}
									</option>
								))}
							</select>
						</label>
						<label className="field field-col">
							<span className="field-label">{t.challengeSum}</span>
							<input
								className="input"
								type="number"
								inputMode="numeric"
								min={MANUAL_CHALLENGE_MIN_SUM}
								max={MANUAL_CHALLENGE_MAX_SUM}
								disabled={challengeColor === 0}
								value={challengeColor === 0 ? "" : challengeSum}
								placeholder="45"
								onChange={(e) =>
									setChallengeSum(e.target.value.replace(/\D/g, "").slice(0, 2))
								}
							/>
						</label>
						{avatars.length ? (
							<label className="field field-col">
								<span className="field-label">{t.avatar}</span>
								<select
									className="input"
									value={avatar}
									onChange={(e) => setAvatar(e.target.value)}
								>
									<option value="">{t.avatarDefault}</option>
									{avatars.map((a) => (
										<option key={a} value={a}>
											{a}
										</option>
									))}
								</select>
							</label>
						) : null}
						<label className="field field-col manual-profile-intro">
							<span className="field-label">{t.selfIntro}</span>
							<textarea
								className="input"
								rows={2}
								maxLength={MANUAL_INTRO_MAX}
								value={selfIntro}
								placeholder={t.selfIntroPlaceholder}
								onChange={(e) => setSelfIntro(e.target.value)}
							/>
						</label>
					</div>
				</details>
			)}

			<div className="manual-import">
				<button
					type="button"
					className="btn btn-ghost btn-sm"
					disabled={list === undefined || pending !== undefined}
					aria-describedby={importHintId}
					onClick={() => fileRef.current?.click()}
				>
					<UploadSimple size={16} aria-hidden />
					{t.importButton}
				</button>
				<input
					ref={fileRef}
					type="file"
					hidden
					accept=".json,.csv,application/json,text/csv"
					onChange={(e) => {
						const file = e.target.files?.[0];
						e.target.value = "";
						void pickFile(file);
					}}
				/>
				<p className="field-hint" id={importHintId}>
					{t.importHint}
				</p>
				<p className="field-hint" role="status">
					{importNote}
				</p>
			</div>
			{importError ? (
				<p className="manual-error" role="alert">
					{t.importErrors[importError]
						.replaceAll("{mb}", "2")
						.replaceAll("{max}", String(IMPORT_MAX_ROWS))}
				</p>
			) : null}
			{preview ? (
				<section
					className="callout manual-import-preview"
					aria-labelledby={importTitleId}
				>
					<h2 id={importTitleId}>
						{t.importFrom.replaceAll("{file}", preview.file)}
					</h2>
					<ul className="manual-import-counts">
						<li>
							{t.importAdded.replaceAll("{n}", String(preview.summary.added))}
						</li>
						<li>
							{t.importImproved.replaceAll(
								"{n}",
								String(preview.summary.improved),
							)}
						</li>
						<li>
							{t.importKept.replaceAll("{n}", String(preview.summary.kept))}
						</li>
						{skipped > 0 ? (
							<li>
								{t.importSkipped
									.replaceAll("{n}", String(skipped))
									.replaceAll(
										"{reasons}",
										reasons
											.map(([n, text]) =>
												text
													.replaceAll("{max}", String(MANUAL_MAX_RECORDS))
													.replaceAll("{n}", String(n)),
											)
											.join(t.importSep),
									)}
							</li>
						) : null}
					</ul>
					<p className="field-hint">
						{changes > 0 ? t.importNotSaved : t.importNothing}
					</p>
					<div className="manual-confirm-actions">
						<button
							ref={applyRef}
							type="button"
							className="btn btn-primary btn-sm"
							disabled={changes === 0 || pending !== undefined}
							onClick={applyPreview}
						>
							{t.importApply}
						</button>
						<button
							ref={cancelRef}
							type="button"
							className="btn btn-ghost btn-sm"
							onClick={() => setPreview(undefined)}
						>
							{t.importCancel}
						</button>
					</div>
				</section>
			) : null}

			{catalog.status === "failed" ? (
				rows.length ? (
					<p className="callout manual-warn" role="alert">
						{t.catalogFailed}
					</p>
				) : (
					<div className="manual-failed" role="alert">
						<p>
							<WarningCircle size={18} weight="fill" aria-hidden />
							{t.catalogFailedEmpty}
						</p>
						<button
							type="button"
							className="btn btn-ghost btn-sm"
							onClick={() => window.location.reload()}
						>
							<ArrowCounterClockwise size={16} aria-hidden />
							{m.phira.reload}
						</button>
					</div>
				)
			) : null}

			<p className="manual-summary">
				<span>
					<span className="meta-label">{t.rks} </span>
					<span className="meta-value">
						{loading || rks == null || !parsed.some((p) => p.rks != null)
							? "—"
							: rks.toFixed(4)}
					</span>
				</span>
				<span className="meta-label">
					{rows.length === 1
						? t.chartsOne
						: t.charts.replaceAll("{n}", String(rows.length))}
				</span>
				{editMode ? (
					<span className="meta-label">
						{t.editCount.replaceAll("{n}", String(editCount))}
					</span>
				) : null}
			</p>

			<Announce>{said}</Announce>

			{loading ? (
				<div className="manual-loading" aria-busy="true">
					<p className="sr-only">{t.loading}</p>
					{rows.slice(0, 4).map((row) => (
						<div key={row.key} className="manual-skeleton" aria-hidden="true">
							<span />
							<span />
							<span />
						</div>
					))}
				</div>
			) : rows.length ? (
				<>
					<div className="manual-toolbar">
						<SegRadio<ManualOrder>
							className="manual-order"
							legend={t.order}
							value={order}
							options={[
								{ value: "desc", label: t.orderDesc },
								{ value: "asc", label: t.orderAsc },
							]}
							onChange={pickOrder}
						/>
						<input
							type="search"
							className="input manual-filter-q"
							aria-label={t.filterPlaceholder}
							placeholder={t.filterPlaceholder}
							value={filterText}
							onChange={(e) => setFilterText(e.target.value)}
						/>
						<SegRadio<FilterLevel>
							className="manual-filter-lv"
							legend={t.filterLevel}
							value={filterLevel}
							options={FILTER_LEVELS.map((lv) => ({
								value: lv,
								label: lv === "ALL" ? t.filterAll : lv,
							}))}
							onChange={setFilterLevel}
						/>
					</div>
					{displayed.length ? (
						<>
							<div className="manual-cols" aria-hidden="true">
								<span>{m.score.chart}</span>
								<span className="num">{t.acc}</span>
								<span className="num">{t.score}</span>
								<span>{t.fc}</span>
								<span className="num">{t.rks}</span>
								<span />
							</div>
							<ul
								className="manual-rows"
								ref={listRef}
								aria-label={t.listLabel}
							>
								{displayed.map((p) => {
									const { row } = p;
									const base = `${ids}-${p.index}`;
									const chartId = `${base}-chart`;
									const showAcc =
										Boolean(p.accError) &&
										(submitted || touched.has(`${row.key}:acc`));
									const showScore =
										Boolean(p.scoreError) &&
										(submitted || touched.has(`${row.key}:score`));
									const estimatedHint = p.score === null && p.estimated != null;
									const showLower = Boolean(p.lowerError);
									const changed = p.status === "added" || p.status === "edited";
									return (
										<li
											key={row.key}
											className="manual-row"
											data-invalid={
												showAcc || showScore || showLower ? "true" : undefined
											}
											data-edited={editMode && changed ? "true" : undefined}
										>
											<div className="manual-song">
												<span className={`chart-level chart-level-${row.rank}`}>
													<span>{row.rank}</span>
													{p.difficulty != null ? (
														<span>{p.difficulty.toFixed(1)}</span>
													) : null}
												</span>
												<span className="manual-song-title">{p.song}</span>
												{editMode && changed ? (
													<span className="manual-edited-tag">
														{p.base ? t.editEdited : t.editAdded}
													</span>
												) : null}
												<span id={chartId} hidden>
													{p.chart}
												</span>
											</div>
											<div className="manual-cell manual-acc">
												<label
													className="manual-label"
													id={`${base}-acc-l`}
													htmlFor={`${base}-acc`}
												>
													{t.acc}
												</label>
												<input
													id={`${base}-acc`}
													data-row={row.key}
													data-field="acc"
													className="input"
													type="text"
													inputMode="decimal"
													autoComplete="off"
													aria-labelledby={`${base}-acc-l ${chartId}`}
													aria-invalid={showAcc || showLower || undefined}
													aria-describedby={
														showAcc || showLower ? `${base}-acc-e` : undefined
													}
													value={row.acc}
													onBlur={() => touch(row.key, "acc")}
													onChange={(e) =>
														patch(row.key, {
															acc: e.target.value
																.replace(/[^\d.]/g, "")
																.slice(0, 10),
														})
													}
												/>
												{showAcc ? (
													<span className="field-error" id={`${base}-acc-e`}>
														{p.accError}
													</span>
												) : showLower ? (
													<span className="field-error" id={`${base}-acc-e`}>
														{p.lowerError}
													</span>
												) : editMode && p.base && p.status !== "same" ? (
													<span className="manual-estimated">
														{t.editSynced.replaceAll(
															"{acc}",
															String(roundAcc(p.base.acc)),
														)}
													</span>
												) : null}
											</div>
											<div className="manual-cell manual-score">
												<label
													className="manual-label"
													id={`${base}-score-l`}
													htmlFor={`${base}-score`}
												>
													{t.score}
												</label>
												<input
													id={`${base}-score`}
													data-row={row.key}
													data-field="score"
													className="input"
													type="text"
													inputMode="numeric"
													autoComplete="off"
													placeholder={
														p.estimated != null ? String(p.estimated) : "—"
													}
													aria-labelledby={`${base}-score-l ${chartId}`}
													aria-invalid={showScore || undefined}
													aria-describedby={
														showScore
															? `${base}-score-e`
															: estimatedHint
																? `${base}-score-h`
																: undefined
													}
													value={row.score}
													onBlur={() => touch(row.key, "score")}
													onChange={(e) =>
														patch(row.key, {
															score: e.target.value
																.replace(/\D/g, "")
																.slice(0, 7),
														})
													}
												/>
												{showScore ? (
													<span className="field-error" id={`${base}-score-e`}>
														{p.scoreError}
													</span>
												) : estimatedHint ? (
													<span
														className="manual-estimated"
														id={`${base}-score-h`}
													>
														{t.scoreEstimated}
													</span>
												) : editMode && p.base && p.status !== "same" ? (
													<span className="manual-estimated">
														{t.editSyncedScore.replaceAll(
															"{score}",
															String(p.base.score ?? 0),
														)}
													</span>
												) : null}
											</div>
											<div className="manual-cell manual-fc">
												<label className="manual-fc-toggle">
													<input
														type="checkbox"
														data-row={row.key}
														data-field="fc"
														aria-labelledby={`${base}-fc-l ${chartId}`}
														checked={p.fc}
														disabled={p.acc === 100}
														onChange={(e) =>
															patch(row.key, { fc: e.target.checked })
														}
													/>
													<span id={`${base}-fc-l`}>{t.fc}</span>
												</label>
											</div>
											<div className="manual-end">
												<p className="manual-cell manual-rks">
													<span className="manual-label">{t.rks} </span>
													<span className="manual-rks-value">
														{p.rks != null ? p.rks.toFixed(2) : "—"}
													</span>
												</p>
												<div className="manual-cell manual-remove">
													{editMode && p.base ? (
														p.status !== "same" && (
															<button
																type="button"
																className="btn btn-quiet btn-icon"
																data-row={row.key}
																data-field="remove"
																aria-label={t.revertRow.replaceAll(
																	"{chart}",
																	p.chart,
																)}
																title={t.revert}
																onClick={() => revert(row.key)}
															>
																<ArrowCounterClockwise size={18} aria-hidden />
															</button>
														)
													) : (
														<button
															type="button"
															className="btn btn-quiet btn-icon"
															data-row={row.key}
															data-field="remove"
															aria-label={t.removeRow.replaceAll(
																"{chart}",
																p.chart,
															)}
															title={t.remove}
															onClick={() => remove(row.key)}
														>
															<Trash size={18} aria-hidden />
														</button>
													)}
												</div>
											</div>
										</li>
									);
								})}
							</ul>
						</>
					) : (
						<p className="manual-empty">{t.filterEmpty}</p>
					)}
				</>
			) : catalog.status === "failed" ? null : (
				<p className="manual-empty">{t.empty}</p>
			)}

			{submitted && !allValid ? (
				<p className="manual-error" role="alert">
					{t.invalid}
				</p>
			) : null}
			{error ? (
				<p className="manual-error" role="alert">
					{error}
				</p>
			) : null}

			<div className="manual-actions">
				<button
					ref={saveRef}
					type="button"
					className="btn btn-primary"
					disabled={loading || !rows.length}
					aria-disabled={pending ? true : undefined}
					aria-busy={pending === "save" || undefined}
					onClick={() => void save()}
				>
					{pending === "save" ? t.saving : editMode ? t.editSave : t.save}
				</button>
				{(editMode ? hadEdits : initial) ? (
					confirmClear === true ? (
						<fieldset
							className="manual-confirm"
							onKeyDown={(e) => {
								if (e.key === "Escape" && !pending) setConfirmClear("back");
							}}
						>
							<legend>
								{editMode ? t.editDiscardConfirm : t.clearConfirm}
							</legend>
							<div className="manual-confirm-actions">
								<button
									type="button"
									className="btn btn-danger"
									aria-disabled={pending ? true : undefined}
									aria-busy={pending === "clear" || undefined}
									onClick={() => void clear()}
								>
									{pending === "clear"
										? t.clearing
										: editMode
											? t.editDiscard
											: t.clear}
								</button>
								<button
									ref={keepRef}
									type="button"
									className="btn btn-ghost"
									aria-disabled={pending ? true : undefined}
									onClick={() => {
										if (!pending) setConfirmClear("back");
									}}
								>
									{m.bind.unbindNo}
								</button>
							</div>
						</fieldset>
					) : (
						<button
							ref={clearRef}
							type="button"
							className="btn btn-quiet manual-clear"
							aria-disabled={pending ? true : undefined}
							onClick={() => {
								if (!pending) setConfirmClear(true);
							}}
						>
							{editMode ? t.editDiscard : t.clear}
						</button>
					)
				) : null}
			</div>
		</>
	);
}
