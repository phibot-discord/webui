"use client";

import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useId, useMemo, useState } from "react";
import {
	ArrowCounterClockwise,
	CaretDown,
	CheckCircle,
	DownloadSimple,
	ImageSquare,
	MagnifyingGlass,
	WarningCircle,
	X,
} from "@/components/icons";
import { Announce, SteadyButton } from "@/components/Tool";
import { useI18n } from "@/i18n/provider";
import { phiraRecordRks } from "@/lib/phira-account";
import {
	type CommunityManualItem,
	normalizeManualScore,
} from "@/lib/phira-community";
import { persistCardReload } from "@/lib/save-refresh";
import { fill } from "@/phi/lib/card-i18n";
import { recordBeats } from "@/phi/lib/manual-score";

type DraftRow = {
	acc: string;
	score: string;
};

type RowError = "both_required" | "bad_acc" | "bad_score" | "below_synced";

type ParsedRow =
	| { kind: "empty" }
	| { kind: "valid"; score: number; accuracy: number }
	| { kind: "error"; code: Exclude<RowError, "below_synced"> };

type RowState = "none" | "synced" | "edit" | "below";

type Filter = "all" | "offline" | "entered";

const PAGE = 60;
const EMPTY: DraftRow = { acc: "", score: "" };

function formatAcc(v: number | undefined): string {
	if (v == null || !Number.isFinite(v)) return "";
	return String(Number(v.toFixed(4)));
}

function draftOf(value: { score: number; accuracy: number }): DraftRow {
	return {
		acc: formatAcc(value.accuracy),
		score: String(Math.round(value.score)),
	};
}

function initialDraft(item: CommunityManualItem): DraftRow {
	if (item.edit) return draftOf(item.edit);
	if (item.synced && !item.hidden) return draftOf(item.synced);
	return EMPTY;
}

function initialDrafts(
	items: readonly CommunityManualItem[],
): Record<string, DraftRow> {
	const out: Record<string, DraftRow> = {};
	for (const item of items) out[item.id] = initialDraft(item);
	return out;
}

function parseDraft(draft: DraftRow | undefined): ParsedRow {
	const accRaw = draft?.acc.trim() ?? "";
	const scoreRaw = draft?.score.trim() ?? "";
	if (!accRaw && !scoreRaw) return { kind: "empty" };
	if (!accRaw || !scoreRaw) return { kind: "error", code: "both_required" };
	if (!/^\d{1,7}$/.test(scoreRaw)) {
		return { kind: "error", code: "bad_score" };
	}
	const norm = normalizeManualScore({ score: scoreRaw, accuracy: accRaw });
	if ("error" in norm) {
		return {
			kind: "error",
			code: norm.error === "invalid_score" ? "bad_score" : "bad_acc",
		};
	}
	return { kind: "valid", score: norm.score, accuracy: norm.accuracy };
}

function sameValue(
	a: { score: number; accuracy: number },
	b: { score: number; accuracy: number },
): boolean {
	return (
		a.score === Math.round(b.score) && Math.abs(a.accuracy - b.accuracy) < 1e-4
	);
}

function sameParsed(a: ParsedRow, b: ParsedRow): boolean {
	if (a.kind !== b.kind) return false;
	if (a.kind === "valid" && b.kind === "valid") return sameValue(a, b);
	return true;
}

function stateOf(item: CommunityManualItem, parsed: ParsedRow): RowState {
	if (parsed.kind !== "valid") return "none";
	if (!item.synced) return "edit";
	if (sameValue(parsed, item.synced)) return "synced";
	return recordBeats(
		{ acc: parsed.accuracy, score: parsed.score },
		{ acc: item.synced.accuracy, score: item.synced.score },
	)
		? "edit"
		: "below";
}

function rowError(parsed: ParsedRow, state: RowState): RowError | undefined {
	if (parsed.kind === "error") return parsed.code;
	return state === "below" ? "below_synced" : undefined;
}

function RowThumb({
	id,
	hasCover,
	coverSrc,
}: {
	id: string;
	hasCover: boolean;
	coverSrc?: string;
}) {
	const [broken, setBroken] = useState(false);
	if (!hasCover || broken) {
		return (
			<span className="community-offline-thumb is-empty" aria-hidden="true">
				<ImageSquare size={15} />
			</span>
		);
	}
	return (
		// biome-ignore lint/performance/noImgElement: R2-cached offline chart thumbnail
		<img
			className="community-offline-thumb"
			src={
				coverSrc ||
				`/api/phira/offline-charts/cover?id=${encodeURIComponent(id)}`
			}
			alt=""
			width={52}
			height={32}
			loading="lazy"
			onError={() => setBroken(true)}
		/>
	);
}

type RowProps = {
	item: CommunityManualItem;
	draft: DraftRow;
	dirty: boolean;
	saving: boolean;
	onChange: (id: string, field: "acc" | "score", value: string) => void;
	onReset: (id: string) => void;
};

const ManualRow = memo(function ManualRow({
	item,
	draft,
	dirty,
	saving,
	onChange,
	onReset,
}: RowProps) {
	const { m } = useI18n();
	const t = m.phiraCommunity;
	const parsed = parseDraft(draft);
	const state = stateOf(item, parsed);
	const error = rowError(parsed, state);
	const target = item.synced ? draftOf(item.synced) : EMPTY;
	const atTarget =
		draft.acc.trim() === target.acc && draft.score.trim() === target.score;
	const previewAcc = Number(draft.acc.trim());
	const previewRks =
		draft.acc.trim() !== "" &&
		Number.isFinite(previewAcc) &&
		previewAcc >= 0 &&
		previewAcc <= 100
			? phiraRecordRks(previewAcc, item.difficulty)
			: undefined;
	const errorText =
		error === "both_required"
			? t.offlineBothRequired
			: error === "bad_acc"
				? t.offlineBadAcc
				: error === "bad_score"
					? t.offlineBadScore
					: error === "below_synced"
						? t.manualBelowSynced
						: undefined;

	return (
		<li
			className={`community-offline-row${dirty ? " is-dirty" : ""}${error ? " is-invalid" : ""}`}
		>
			<div className="community-offline-meta">
				<RowThumb
					id={item.id}
					hasCover={item.hasCover}
					coverSrc={item.coverSrc}
				/>
				<div className="community-offline-info">
					<div className="community-offline-name-row">
						<span className={`chart-level chart-level-${item.rank}`}>
							<span>{item.rank}</span>
							<span>{item.difficulty.toFixed(1)}</span>
						</span>
						<span className="community-offline-name" title={item.name}>
							{item.name}
						</span>
					</div>
					<div className="community-offline-sub">
						<span className="community-offline-id">#{item.id}</span>
						<span className="community-offline-src">
							{item.online ? t.manualOnline : t.manualOffline}
						</span>
						{item.badge ? (
							<span className="community-offline-badge">{item.badge}</span>
						) : null}
						{item.hasPack ? (
							<a
								className="community-offline-dl"
								href={`/api/phira/offline-charts/download?id=${encodeURIComponent(item.id)}`}
								download
							>
								<DownloadSimple size={12} aria-hidden="true" />
								<span>{t.offlineDownloadPack}</span>
							</a>
						) : null}
						{item.synced ? (
							<span className="community-offline-synced">
								{fill(t.manualSynced, {
									source:
										item.synced.from === "phira"
											? "Phira"
											: t.offlineFromSuonasi,
									acc: formatAcc(item.synced.accuracy),
									score: Math.round(item.synced.score),
								})}
							</span>
						) : null}
						{item.hidden && parsed.kind === "empty" ? (
							<span className="community-offline-src">{t.manualHidden}</span>
						) : null}
						{state === "edit" ? (
							<span className="community-offline-edited">{t.manualEdited}</span>
						) : null}
						{previewRks != null ? (
							<span className="community-offline-rks">
								{fill(t.offlineRksPreview, {
									rks: previewRks.toFixed(2),
								})}
							</span>
						) : null}
					</div>
				</div>
			</div>

			<div className="community-offline-inputs">
				<label className="community-offline-field">
					<span className="community-offline-field-label">
						{t.offlineAccLabel}
					</span>
					<input
						className="input community-offline-input"
						type="text"
						inputMode="decimal"
						value={draft.acc}
						placeholder="99.50"
						disabled={saving}
						aria-invalid={error && error !== "bad_score" ? true : undefined}
						onChange={(e) => onChange(item.id, "acc", e.target.value)}
					/>
				</label>
				<label className="community-offline-field">
					<span className="community-offline-field-label">
						{t.offlineScoreLabel}
					</span>
					<input
						className="input community-offline-input"
						type="text"
						inputMode="numeric"
						value={draft.score}
						placeholder="995000"
						disabled={saving}
						aria-invalid={error && error !== "bad_acc" ? true : undefined}
						onChange={(e) =>
							onChange(
								item.id,
								"score",
								e.target.value.replace(/[^\d]/g, "").slice(0, 7),
							)
						}
					/>
				</label>
				<button
					type="button"
					className="btn btn-quiet btn-sm community-offline-clear"
					disabled={saving || atTarget}
					aria-label={fill(
						item.synced ? t.manualRevertChart : t.offlineClearChart,
						{ name: item.name },
					)}
					title={item.synced ? t.manualRevert : t.offlineClear}
					onClick={() => onReset(item.id)}
				>
					{item.synced ? (
						<ArrowCounterClockwise size={15} aria-hidden="true" />
					) : (
						<X size={15} aria-hidden="true" />
					)}
				</button>
			</div>

			{errorText ? (
				<p className="community-offline-row-error" role="alert">
					{errorText}
				</p>
			) : null}
		</li>
	);
});

export function CommunityManualAccordion({
	items,
}: {
	items: CommunityManualItem[];
}) {
	const { m } = useI18n();
	const t = m.phiraCommunity;
	const router = useRouter();
	const searchId = useId();
	const [open, setOpen] = useState(false);
	const [baseline, setBaseline] = useState<Record<string, DraftRow>>(() =>
		initialDrafts(items),
	);
	const [drafts, setDrafts] = useState<Record<string, DraftRow>>(() =>
		initialDrafts(items),
	);
	const [query, setQuery] = useState("");
	const [filter, setFilter] = useState<Filter>("all");
	const [limit, setLimit] = useState(PAGE);
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState<string>();
	const [savedMsg, setSavedMsg] = useState<string>();
	const [announced, setAnnounced] = useState("");

	const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

	const itemSig = useMemo(
		() =>
			items
				.map(
					(i) =>
						`${i.id}:${i.edit?.score ?? ""}:${i.edit?.accuracy ?? ""}:${i.synced?.score ?? ""}:${i.synced?.accuracy ?? ""}:${i.hidden ? 1 : 0}`,
				)
				.join("|"),
		[items],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: itemSig captures server-side updates to items
	useEffect(() => {
		const next = initialDrafts(items);
		setBaseline(next);
		setDrafts((prev) => {
			const merged: Record<string, DraftRow> = {};
			for (const item of items) {
				merged[item.id] = prev[item.id] ?? next[item.id]!;
			}
			return merged;
		});
	}, [itemSig]);

	const { dirtyIds, invalidIds, enteredIds, offlineCount } = useMemo(() => {
		const dirty: string[] = [];
		const invalid: string[] = [];
		const entered = new Set<string>();
		let offline = 0;
		for (const item of items) {
			if (!item.online) offline += 1;
			const cur = parseDraft(drafts[item.id]);
			const state = stateOf(item, cur);
			if (state === "edit") entered.add(item.id);
			const isDirty = !sameParsed(cur, parseDraft(baseline[item.id]));
			if (isDirty) dirty.push(item.id);
			if ((isDirty || cur.kind === "error") && rowError(cur, state)) {
				invalid.push(item.id);
			}
		}
		return {
			dirtyIds: dirty,
			invalidIds: invalid,
			enteredIds: entered,
			offlineCount: offline,
		};
	}, [items, drafts, baseline]);

	const dirtySet = useMemo(() => new Set(dirtyIds), [dirtyIds]);

	const matching = useMemo(() => {
		const q = query.trim().toLowerCase();
		return items.filter((item) => {
			if (filter === "offline" && item.online) return false;
			if (
				filter === "entered" &&
				!enteredIds.has(item.id) &&
				!dirtySet.has(item.id)
			) {
				return false;
			}
			if (!q) return true;
			return (
				item.name.toLowerCase().includes(q) ||
				item.id.toLowerCase().includes(q) ||
				item.badge.toLowerCase().includes(q) ||
				item.difficulty.toFixed(1).includes(q)
			);
		});
	}, [items, query, filter, enteredIds, dirtySet]);

	const updateRow = useCallback(
		(id: string, field: "acc" | "score", value: string) => {
			setSavedMsg(undefined);
			setSaveError(undefined);
			setDrafts((prev) => {
				const cur = prev[id] ?? EMPTY;
				const next: DraftRow = { ...cur, [field]: value };
				if (field === "acc" && !cur.score.trim()) {
					const n = Number(value.trim());
					if (Number.isFinite(n) && n === 100) next.score = "1000000";
				} else if (field === "score" && !cur.acc.trim()) {
					if (value.trim() === "1000000") next.acc = "100";
				}
				return { ...prev, [id]: next };
			});
		},
		[],
	);

	const resetRow = useCallback(
		(id: string) => {
			setSavedMsg(undefined);
			setSaveError(undefined);
			const item = byId.get(id);
			setDrafts((prev) => ({
				...prev,
				[id]: item?.synced ? draftOf(item.synced) : EMPTY,
			}));
		},
		[byId],
	);

	if (!items.length) return null;

	function pickFilter(next: Filter) {
		setFilter(next);
		setLimit(PAGE);
	}

	function discardChanges() {
		setDrafts({ ...baseline });
		setSaveError(undefined);
		setSavedMsg(undefined);
	}

	async function onSave() {
		if (saving || !dirtyIds.length) return;
		if (invalidIds.length) {
			setSaveError(t.offlineFixErrors);
			return;
		}
		setSaving(true);
		setSaveError(undefined);
		setSavedMsg(undefined);
		try {
			const payload: Record<
				string,
				{ score: number; accuracy: number } | null
			> = {};
			for (const id of dirtyIds) {
				const item = byId.get(id);
				const parsed = parseDraft(drafts[id]);
				if (!item) continue;
				payload[id] =
					parsed.kind === "valid" && stateOf(item, parsed) === "edit"
						? { score: parsed.score, accuracy: parsed.accuracy }
						: null;
			}
			const res = await fetch("/api/phira-community/offline", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ scores: payload }),
			});
			const body = (await res.json().catch(() => ({}))) as {
				ok?: boolean;
				error?: string;
				dropped?: number;
			};
			if (!res.ok || body.ok !== true) {
				setSaveError(body.error || t.offlineSaveFailed);
				return;
			}
			const nextBaseline: Record<string, DraftRow> = { ...baseline };
			for (const id of dirtyIds) {
				const parsed = parseDraft(drafts[id]);
				nextBaseline[id] = parsed.kind === "valid" ? draftOf(parsed) : EMPTY;
			}
			setBaseline(nextBaseline);
			setDrafts((prev) => {
				const next = { ...prev };
				for (const id of dirtyIds) next[id] = nextBaseline[id]!;
				return next;
			});
			const msg = body.dropped
				? fill(t.manualDropped, { n: body.dropped })
				: t.offlineSaved;
			setSavedMsg(msg);
			setAnnounced(msg);
			persistCardReload();
			router.refresh();
		} catch {
			setSaveError(t.offlineSaveFailed);
		} finally {
			setSaving(false);
		}
	}

	const shown = matching.slice(0, limit);
	const remaining = matching.length - shown.length;

	return (
		<details
			className="community-offline"
			onToggle={(e) => setOpen(e.currentTarget.open)}
		>
			<summary className="community-offline-summary">
				<span className="community-offline-title-wrap">
					<span className="community-offline-title">{t.offlineTitle}</span>
					<span className="community-offline-pill">
						{fill(t.offlineCount, { n: items.length })}
					</span>
					{enteredIds.size > 0 ? (
						<span className="community-offline-pill is-accent">
							{fill(t.offlineEntered, { n: enteredIds.size })}
						</span>
					) : null}
					{dirtyIds.length > 0 ? (
						<span className="community-offline-pill is-dirty">
							{fill(t.offlineUnsaved, { n: dirtyIds.length })}
						</span>
					) : null}
				</span>
				<CaretDown
					className="community-offline-caret"
					size={16}
					aria-hidden="true"
				/>
			</summary>

			{open ? (
				<div className="community-offline-body">
					<p className="community-offline-hint">{t.offlineHint}</p>

					<div className="community-offline-toolbar">
						<div className="community-offline-search">
							<MagnifyingGlass
								className="community-offline-search-icon"
								size={16}
								aria-hidden="true"
							/>
							<label className="sr-only" htmlFor={searchId}>
								{t.offlineSearchLabel}
							</label>
							<input
								id={searchId}
								className="input community-offline-search-input"
								type="search"
								value={query}
								onChange={(e) => {
									setQuery(e.target.value);
									setLimit(PAGE);
								}}
								placeholder={t.offlineSearchPlaceholder}
								autoComplete="off"
								spellCheck={false}
							/>
						</div>

						<div className="seg community-offline-filter">
							<button
								type="button"
								aria-pressed={filter === "all"}
								onClick={() => pickFilter("all")}
							>
								{fill(t.offlineFilterAll, { n: items.length })}
							</button>
							<button
								type="button"
								aria-pressed={filter === "offline"}
								onClick={() => pickFilter("offline")}
							>
								{fill(t.manualFilterOffline, { n: offlineCount })}
							</button>
							<button
								type="button"
								aria-pressed={filter === "entered"}
								onClick={() => pickFilter("entered")}
							>
								{fill(t.offlineFilterEntered, { n: enteredIds.size })}
							</button>
						</div>

						<div className="community-offline-actions">
							{dirtyIds.length > 0 ? (
								<button
									type="button"
									className="btn btn-ghost btn-sm"
									disabled={saving}
									onClick={discardChanges}
								>
									{t.offlineDiscard}
								</button>
							) : null}
							<SteadyButton
								type="button"
								className="btn-primary btn-sm"
								aria-disabled={
									saving ||
									!dirtyIds.length ||
									invalidIds.length > 0 ||
									undefined
								}
								aria-busy={saving || undefined}
								labels={[t.offlineSave, t.offlineSaving]}
								onClick={() => void onSave()}
							>
								{saving ? t.offlineSaving : t.offlineSave}
							</SteadyButton>
						</div>
					</div>

					{saveError ? (
						<p className="community-offline-msg is-error" role="alert">
							<WarningCircle size={16} weight="fill" aria-hidden="true" />
							<span>{saveError}</span>
						</p>
					) : null}
					{savedMsg && !saveError ? (
						<p className="community-offline-msg is-ok" role="status">
							<CheckCircle size={16} weight="fill" aria-hidden="true" />
							<span>{savedMsg}</span>
						</p>
					) : null}

					{shown.length === 0 ? (
						<p className="community-offline-empty">
							{filter === "entered" && !query.trim()
								? t.offlineNoEntered
								: t.offlineNoMatch}
						</p>
					) : (
						<ul className="community-offline-list">
							{shown.map((item) => (
								<ManualRow
									key={item.id}
									item={item}
									draft={drafts[item.id] ?? EMPTY}
									dirty={dirtySet.has(item.id)}
									saving={saving}
									onChange={updateRow}
									onReset={resetRow}
								/>
							))}
						</ul>
					)}
					{remaining > 0 ? (
						<button
							type="button"
							className="btn btn-ghost btn-sm community-offline-more"
							onClick={() => setLimit((n) => n + PAGE * 2)}
						>
							{fill(t.manualShowMore, {
								n: Math.min(remaining, PAGE * 2),
								shown: shown.length,
								total: matching.length,
							})}
						</button>
					) : null}
				</div>
			) : null}
			<Announce>{announced}</Announce>
		</details>
	);
}
