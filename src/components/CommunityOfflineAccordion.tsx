"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import {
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
	type CommunityOfflineItem,
	normalizeManualScore,
} from "@/lib/phira-community";
import { persistCardReload } from "@/lib/save-refresh";
import { fill } from "@/phi/lib/card-i18n";

type DraftRow = {
	acc: string;
	score: string;
};

type ParsedRow =
	| { kind: "empty" }
	| { kind: "valid"; score: number; accuracy: number }
	| { kind: "error"; code: "both_required" | "bad_acc" | "bad_score" };

function formatAcc(v: number | undefined): string {
	if (v == null || !Number.isFinite(v)) return "";
	return String(Number(v.toFixed(4)));
}

function initialDrafts(
	items: readonly CommunityOfflineItem[],
): Record<string, DraftRow> {
	const out: Record<string, DraftRow> = {};
	for (const item of items) {
		out[item.id] = {
			acc: formatAcc(item.accuracy),
			score: item.score != null ? String(Math.round(item.score)) : "",
		};
	}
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

function sameParsed(a: ParsedRow, b: ParsedRow): boolean {
	if (a.kind !== b.kind) return false;
	if (a.kind === "valid" && b.kind === "valid") {
		return a.score === b.score && Math.abs(a.accuracy - b.accuracy) < 1e-6;
	}
	return true;
}

function OfflineRowThumb({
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

export function CommunityOfflineAccordion({
	items,
}: {
	items: CommunityOfflineItem[];
}) {
	const { m } = useI18n();
	const t = m.phiraCommunity;
	const router = useRouter();
	const searchId = useId();
	const [baseline, setBaseline] = useState<Record<string, DraftRow>>(() =>
		initialDrafts(items),
	);
	const [drafts, setDrafts] = useState<Record<string, DraftRow>>(() =>
		initialDrafts(items),
	);
	const [query, setQuery] = useState("");
	const [filter, setFilter] = useState<"all" | "entered">("all");
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState<string>();
	const [savedMsg, setSavedMsg] = useState<string>();
	const [announced, setAnnounced] = useState("");

	// Keep baseline synced when server refreshes items and user has no unsaved edits
	const itemSig = useMemo(
		() =>
			items
				.map((i) => `${i.id}:${i.score ?? ""}:${i.accuracy ?? ""}`)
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

	const { dirtyIds, invalidIds, enteredCount } = useMemo(() => {
		const dirty: string[] = [];
		const invalid: string[] = [];
		let entered = 0;
		for (const item of items) {
			const cur = parseDraft(drafts[item.id]);
			const base = parseDraft(baseline[item.id]);
			if (cur.kind === "valid") entered += 1;
			if (!sameParsed(cur, base)) {
				dirty.push(item.id);
				if (cur.kind === "error") invalid.push(item.id);
			} else if (cur.kind === "error") {
				invalid.push(item.id);
			}
		}
		return { dirtyIds: dirty, invalidIds: invalid, enteredCount: entered };
	}, [items, drafts, baseline]);

	const dirtySet = useMemo(() => new Set(dirtyIds), [dirtyIds]);

	const visibleItems = useMemo(() => {
		const q = query.trim().toLowerCase();
		return items.filter((item) => {
			if (filter === "entered") {
				const d = drafts[item.id];
				const hasVal = Boolean(d?.acc.trim() || d?.score.trim());
				if (!hasVal && !dirtySet.has(item.id)) return false;
			}
			if (!q) return true;
			return (
				item.name.toLowerCase().includes(q) ||
				item.id.toLowerCase().includes(q) ||
				item.badge.toLowerCase().includes(q) ||
				item.difficulty.toFixed(1).includes(q)
			);
		});
	}, [items, query, filter, drafts, dirtySet]);

	if (!items.length) return null;

	function updateRow(id: string, field: "acc" | "score", value: string) {
		setSavedMsg(undefined);
		setSaveError(undefined);
		setDrafts((prev) => {
			const cur = prev[id] ?? { acc: "", score: "" };
			const next: DraftRow = { ...cur, [field]: value };
			if (field === "acc" && !cur.score.trim()) {
				const n = Number(value.trim());
				if (Number.isFinite(n) && n === 100) {
					next.score = "1000000";
				}
			} else if (field === "score" && !cur.acc.trim()) {
				if (value.trim() === "1000000") {
					next.acc = "100";
				}
			}
			return { ...prev, [id]: next };
		});
	}

	function clearRow(id: string) {
		setSavedMsg(undefined);
		setSaveError(undefined);
		setDrafts((prev) => ({ ...prev, [id]: { acc: "", score: "" } }));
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
				const parsed = parseDraft(drafts[id]);
				if (parsed.kind === "empty") {
					payload[id] = null;
				} else if (parsed.kind === "valid") {
					payload[id] = { score: parsed.score, accuracy: parsed.accuracy };
				}
			}
			const res = await fetch("/api/phira-community/offline", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ scores: payload }),
			});
			const body = (await res.json().catch(() => ({}))) as {
				ok?: boolean;
				error?: string;
				enteredCount?: number;
			};
			if (!res.ok || body.ok !== true) {
				setSaveError(body.error || t.offlineSaveFailed);
				return;
			}
			const nextBaseline: Record<string, DraftRow> = { ...baseline };
			const nextDrafts: Record<string, DraftRow> = { ...drafts };
			for (const id of dirtyIds) {
				const parsed = parseDraft(drafts[id]);
				const normalized: DraftRow =
					parsed.kind === "valid"
						? { acc: formatAcc(parsed.accuracy), score: String(parsed.score) }
						: { acc: "", score: "" };
				nextBaseline[id] = normalized;
				nextDrafts[id] = normalized;
			}
			setBaseline(nextBaseline);
			setDrafts(nextDrafts);
			setSavedMsg(t.offlineSaved);
			setAnnounced(t.offlineSaved);
			persistCardReload();
			router.refresh();
		} catch {
			setSaveError(t.offlineSaveFailed);
		} finally {
			setSaving(false);
		}
	}

	function rowErrorText(code: "both_required" | "bad_acc" | "bad_score") {
		if (code === "both_required") return t.offlineBothRequired;
		if (code === "bad_acc") return t.offlineBadAcc;
		return t.offlineBadScore;
	}

	return (
		<details className="community-offline">
			<summary className="community-offline-summary">
				<span className="community-offline-title-wrap">
					<span className="community-offline-title">{t.offlineTitle}</span>
					<span className="community-offline-pill">
						{fill(t.offlineCount, { n: items.length })}
					</span>
					{enteredCount > 0 ? (
						<span className="community-offline-pill is-accent">
							{fill(t.offlineEntered, { n: enteredCount })}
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
							onChange={(e) => setQuery(e.target.value)}
							placeholder={t.offlineSearchPlaceholder}
							autoComplete="off"
							spellCheck={false}
						/>
					</div>

					<div className="seg community-offline-filter">
						<button
							type="button"
							aria-pressed={filter === "all"}
							onClick={() => setFilter("all")}
						>
							{fill(t.offlineFilterAll, { n: items.length })}
						</button>
						<button
							type="button"
							aria-pressed={filter === "entered"}
							onClick={() => setFilter("entered")}
						>
							{fill(t.offlineFilterEntered, { n: enteredCount })}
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
								saving || !dirtyIds.length || invalidIds.length > 0 || undefined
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

				{visibleItems.length === 0 ? (
					<p className="community-offline-empty">
						{filter === "entered" && !query.trim()
							? t.offlineNoEntered
							: t.offlineNoMatch}
					</p>
				) : (
					<ul className="community-offline-list">
						{visibleItems.map((item) => {
							const draft = drafts[item.id] ?? { acc: "", score: "" };
							const parsed = parseDraft(draft);
							const dirty = dirtySet.has(item.id);
							const hasAny = Boolean(draft.acc.trim() || draft.score.trim());
							const previewAcc = Number(draft.acc.trim());
							const previewRks =
								draft.acc.trim() !== "" &&
								Number.isFinite(previewAcc) &&
								previewAcc >= 0 &&
								previewAcc <= 100
									? phiraRecordRks(previewAcc, item.difficulty)
									: undefined;

							return (
								<li
									key={item.id}
									className={`community-offline-row${dirty ? " is-dirty" : ""}${parsed.kind === "error" ? " is-invalid" : ""}`}
								>
									<div className="community-offline-meta">
										<OfflineRowThumb
											id={item.id}
											hasCover={item.hasCover}
											coverSrc={item.coverSrc}
										/>
										<div className="community-offline-info">
											<div className="community-offline-name-row">
												<span
													className={`chart-level chart-level-${item.rank}`}
												>
													<span>{item.rank}</span>
													<span>{item.difficulty.toFixed(1)}</span>
												</span>
												<span
													className="community-offline-name"
													title={item.name}
												>
													{item.name}
												</span>
											</div>
											<div className="community-offline-sub">
												<span className="community-offline-id">#{item.id}</span>
												{item.badge ? (
													<span className="community-offline-badge">
														{item.badge}
													</span>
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
												{item.source === "suonasi" && !dirty ? (
													<span className="community-offline-src">
														{t.offlineFromSuonasi}
													</span>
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
												aria-invalid={
													parsed.kind === "error" && parsed.code !== "bad_score"
														? true
														: undefined
												}
												onChange={(e) =>
													updateRow(item.id, "acc", e.target.value)
												}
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
												aria-invalid={
													parsed.kind === "error" && parsed.code !== "bad_acc"
														? true
														: undefined
												}
												onChange={(e) =>
													updateRow(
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
											disabled={saving || !hasAny}
											aria-label={fill(t.offlineClearChart, {
												name: item.name,
											})}
											title={t.offlineClear}
											onClick={() => clearRow(item.id)}
										>
											<X size={15} aria-hidden="true" />
										</button>
									</div>

									{parsed.kind === "error" ? (
										<p className="community-offline-row-error" role="alert">
											{rowErrorText(parsed.code)}
										</p>
									) : null}
								</li>
							);
						})}
					</ul>
				)}
			</div>
			<Announce>{announced}</Announce>
		</details>
	);
}
