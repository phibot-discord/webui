"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
	ArrowCounterClockwise,
	CheckCircle,
	ImageSquare,
	MagnifyingGlass,
	WarningCircle,
} from "@/components/icons";
import Link from "@/components/LocaleLink";
import { TimedText } from "@/components/SyncTime";
import { SteadyButton } from "@/components/Tool";
import { useI18n } from "@/i18n/provider";
import { saveBlob } from "@/lib/apk-version";
import type { PhiraRank } from "@/lib/phira-account";
import { fill } from "@/phi/lib/card-i18n";

type OfflinePackEntry = {
	id: string;
	number: number;
	name: string;
	difficulty: number | null;
	badge: string;
	rank: PhiraRank;
	filename: string;
	size: number;
	hasCover: boolean;
};

type DownloadState =
	| { status: "preparing" }
	| { status: "busy"; loaded: number; total: number }
	| { status: "done"; file: string }
	| { status: "failed"; missing: boolean };

function formatSize(bytes: number): string {
	if (!(bytes > 0)) return "";
	if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${bytes} B`;
}

function fileNameOf(res: Response, fallback: string) {
	const cd = res.headers.get("content-disposition") ?? "";
	const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
	if (star?.[1]) {
		try {
			return decodeURIComponent(star[1]);
		} catch {}
	}
	return /filename="([^"]+)"/i.exec(cd)?.[1] ?? fallback;
}

function OfflineThumb({ id, hasCover }: { id: string; hasCover: boolean }) {
	const [broken, setBroken] = useState(false);
	if (!hasCover || broken) {
		return (
			<span className="phira-offline-thumb is-empty" aria-hidden="true">
				<ImageSquare size={18} />
			</span>
		);
	}
	return (
		// biome-ignore lint/performance/noImgElement: R2-cached community offline chart cover
		<img
			className="phira-offline-thumb"
			src={`/api/phira/offline-charts/cover?id=${encodeURIComponent(id)}`}
			alt=""
			width={76}
			height={44}
			loading="lazy"
			onError={() => setBroken(true)}
		/>
	);
}

export function PhiraOfflinePacks({
	onSay,
}: {
	onSay: (text: string) => void;
}) {
	const { m } = useI18n();
	const t = m.phira;
	const ids = useId();
	const titleId = `${ids}-title`;
	const searchId = `${ids}-search`;
	const aborts = useRef(new Map<string, AbortController>());
	const [state, setState] = useState<
		| { status: "loading" }
		| {
				status: "ready";
				version: string;
				savedAt?: string;
				charts: OfflinePackEntry[];
		  }
		| { status: "failed" }
	>({ status: "loading" });
	const [query, setQuery] = useState("");
	const [downloads, setDownloads] = useState<Record<string, DownloadState>>({});

	useEffect(() => {
		const ac = new AbortController();
		fetch("/api/phira/offline-charts", { signal: ac.signal })
			.then(async (res) => {
				if (!res.ok) {
					setState({ status: "failed" });
					return;
				}
				const body = (await res.json()) as {
					version?: string;
					savedAt?: string;
					charts?: OfflinePackEntry[];
				};
				setState({
					status: "ready",
					version: String(body.version ?? ""),
					savedAt: body.savedAt,
					charts: Array.isArray(body.charts) ? body.charts : [],
				});
			})
			.catch(() => {
				if (!ac.signal.aborted) setState({ status: "failed" });
			});
		return () => ac.abort();
	}, []);

	useEffect(() => {
		const running = aborts.current;
		return () => {
			for (const ac of running.values()) ac.abort();
		};
	}, []);

	const visible = useMemo(() => {
		if (state.status !== "ready") return [];
		const q = query.trim().toLowerCase();
		if (!q) return state.charts;
		return state.charts.filter(
			(c) =>
				c.name.toLowerCase().includes(q) ||
				c.id.toLowerCase().includes(q) ||
				c.badge.toLowerCase().includes(q) ||
				c.difficulty?.toFixed(1).includes(q),
		);
	}, [state, query]);

	function setDownload(id: string, next: DownloadState) {
		setDownloads((prev) => ({ ...prev, [id]: next }));
	}

	async function download(item: OfflinePackEntry) {
		if (aborts.current.has(item.id)) return;
		const ac = new AbortController();
		aborts.current.set(item.id, ac);
		setDownload(item.id, { status: "preparing" });
		setSaid(`${t.offlinePreparing} ${item.name}`);
		try {
			const baseQuery = `id=${encodeURIComponent(item.id)}`;
			let res: Response | undefined;
			let file = item.filename || `${item.name}.zip`;
			const resolved = await fetch(
				`/api/phira/offline-charts/download?${baseQuery}&resolve=1`,
				{ signal: ac.signal },
			);
			if (!resolved.ok) {
				setDownload(item.id, {
					status: "failed",
					missing: resolved.status === 404,
				});
				setSaid(resolved.status === 404 ? t.missing : t.failed);
				return;
			}
			const info = (await resolved.json()) as {
				url?: string;
				filename?: string;
				size?: number;
			};
			if (info.filename) file = info.filename;
			setDownload(item.id, {
				status: "busy",
				loaded: 0,
				total: info.size || item.size || 0,
			});
			setSaid(`${t.downloading} ${item.name}`);

			if (info.url) {
				try {
					const direct = await fetch(info.url, { signal: ac.signal });
					if (direct.ok || direct.status === 404) res = direct;
				} catch {
					if (ac.signal.aborted) return;
				}
			}
			if (!res) {
				res = await fetch(
					`/api/phira/offline-charts/download?${baseQuery}&stream=1`,
					{ signal: ac.signal },
				);
				if (res.ok) file = fileNameOf(res, file);
			}
			if (!res.ok) {
				setDownload(item.id, {
					status: "failed",
					missing: res.status === 404,
				});
				setSaid(res.status === 404 ? t.missing : t.failed);
				return;
			}

			const total =
				Number(res.headers.get("content-length")) ||
				info.size ||
				item.size ||
				0;
			const chunks: Uint8Array<ArrayBuffer>[] = [];
			let loaded = 0;
			let shown = 0;
			const reader = res.body?.getReader();
			if (reader) {
				for (;;) {
					const { done, value } = await reader.read();
					if (done) break;
					chunks.push(value);
					loaded += value.byteLength;
					const pct = total ? Math.floor((loaded / total) * 100) : 0;
					if (pct !== shown) {
						shown = pct;
						setDownload(item.id, { status: "busy", loaded, total });
					}
				}
			} else {
				chunks.push(new Uint8Array(await res.arrayBuffer()));
			}
			saveBlob(new Blob(chunks, { type: "application/zip" }), file);
			setDownload(item.id, { status: "done", file });
			setSaid(t.downloaded.replaceAll("{file}", file));
		} catch {
			if (ac.signal.aborted) return;
			setDownload(item.id, { status: "failed", missing: false });
			setSaid(t.failed);
		} finally {
			if (aborts.current.get(item.id) === ac) aborts.current.delete(item.id);
		}
	}

	function setSaid(text: string) {
		onSay(text);
	}

	return (
		<section className="callout phira-offline" aria-labelledby={titleId}>
			<div className="phira-offline-head">
				<div className="phira-offline-title-row">
					<h2 id={titleId}>{t.offlineTitle}</h2>
				</div>
				<div className="phira-offline-pills">
					{state.status === "loading" ? (
						<span className="phira-offline-loading-note" role="status">
							<span className="phira-spinner" aria-hidden="true" />
							{t.offlineLoading}
						</span>
					) : null}
					{state.status === "ready" && state.version ? (
						<span className="phira-offline-pill">Suonasi {state.version}</span>
					) : null}
					{state.status === "ready" && state.charts.length > 0 ? (
						<span className="phira-offline-pill">
							{fill(t.offlineCount, { n: state.charts.length })}
						</span>
					) : null}
				</div>
				<p className="phira-offline-desc">{t.offlineBody}</p>
				{state.status === "ready" && state.savedAt ? (
					<p className="phira-offline-desc">
						<TimedText text={t.offlineSaved} iso={state.savedAt} />
					</p>
				) : null}
				<Link
					className="phira-mp-link"
					href="/me/phira-community/b30"
					prefetch={false}
				>
					{t.offlineCommunityLink}
				</Link>
			</div>

			<div className="phira-offline-body">
				{state.status === "loading" ? (
					<div
						className="phira-offline-skel-list"
						aria-busy="true"
						aria-hidden="true"
					>
						{[0, 1, 2, 3, 4].map((n) => (
							<div key={n} className="phira-offline-skel">
								<span className="phira-offline-skel-thumb" />
								<span className="phira-offline-skel-lines">
									<b />
									<b />
								</span>
								<span className="phira-offline-skel-action" />
							</div>
						))}
					</div>
				) : state.status === "failed" ? (
					<div className="phira-failed" role="alert">
						<p>
							<WarningCircle size={18} weight="fill" aria-hidden />
							{t.offlineFailed}
						</p>
					</div>
				) : state.charts.length === 0 ? (
					<p className="phira-offline-empty">{t.offlineEmpty}</p>
				) : (
					<>
						{state.charts.length >= 6 ? (
							<div className="phira-offline-search">
								<MagnifyingGlass
									className="phira-offline-search-icon"
									size={16}
									aria-hidden="true"
								/>
								<label className="sr-only" htmlFor={searchId}>
									{t.offlineSearchLabel}
								</label>
								<input
									id={searchId}
									className="input phira-offline-search-input"
									type="search"
									value={query}
									onChange={(e) => setQuery(e.target.value)}
									placeholder={t.offlineSearchPlaceholder}
									autoComplete="off"
									spellCheck={false}
								/>
							</div>
						) : null}

						{visible.length === 0 ? (
							<p className="phira-offline-empty">{t.offlineNoMatch}</p>
						) : (
							<ul className="phira-offline-list">
								{visible.map((item) => {
									const dl = downloads[item.id];
									const preparing = dl?.status === "preparing";
									const busy = dl?.status === "busy";
									const active = preparing || busy;
									const pct =
										busy && dl.total
											? Math.min(100, Math.round((dl.loaded / dl.total) * 100))
											: undefined;
									const missing = dl?.status === "failed" && dl.missing;
									const statusId = `${ids}-${item.id}-status`;
									const sizeText = formatSize(item.size);

									return (
										<li key={item.id} className="phira-offline-row">
											<OfflineThumb id={item.id} hasCover={item.hasCover} />
											<div className="phira-offline-meta">
												<div className="phira-offline-name-row">
													<span
														className={`chart-level chart-level-${item.rank}`}
													>
														<span>{item.rank}</span>
														{item.difficulty != null ? (
															<span>{item.difficulty.toFixed(1)}</span>
														) : null}
													</span>
													<span
														className="phira-offline-name"
														title={item.name}
													>
														{item.name}
													</span>
												</div>
												<div className="phira-offline-sub">
													<span>#{item.id}</span>
													{item.badge ? <span>{item.badge}</span> : null}
													{sizeText ? <span>{sizeText}</span> : null}
												</div>
											</div>
											<SteadyButton
												type="button"
												className="btn-ghost phira-download"
												labels={[
													t.offlineDownload,
													t.offlinePreparing,
													t.downloading,
													t.downloadingPct.replaceAll("{pct}", "100"),
												]}
												aria-describedby={dl && !active ? statusId : undefined}
												aria-busy={active || undefined}
												aria-disabled={active || missing || undefined}
												onClick={() => {
													if (!active && !missing) void download(item);
												}}
											>
												{preparing
													? t.offlinePreparing
													: busy
														? pct != null
															? t.downloadingPct.replaceAll(
																	"{pct}",
																	String(pct),
																)
															: t.downloading
														: t.offlineDownload}
												<span className="sr-only">{` · ${item.name}`}</span>
											</SteadyButton>
											{active ? (
												<progress
													className="phira-progress"
													max={busy && dl.total ? dl.total : undefined}
													value={busy && dl.total ? dl.loaded : undefined}
													aria-hidden="true"
												/>
											) : null}
											{dl && !active ? (
												<p className={`phira-status phira-status-${dl.status}`}>
													{dl.status === "done" ? (
														<>
															<CheckCircle
																size={16}
																weight="fill"
																aria-hidden
															/>
															<span className="phira-status-text" id={statusId}>
																{t.downloaded.replaceAll("{file}", dl.file)}
															</span>
														</>
													) : (
														<>
															<WarningCircle
																size={16}
																weight="fill"
																aria-hidden
															/>
															<span className="phira-status-text" id={statusId}>
																{dl.missing ? t.missing : t.failed}
															</span>
															{dl.missing ? null : (
																<button
																	type="button"
																	className="btn btn-quiet btn-sm"
																	onClick={() => void download(item)}
																>
																	<ArrowCounterClockwise
																		size={16}
																		aria-hidden
																	/>
																	{m.error.retry}
																</button>
															)}
														</>
													)}
												</p>
											) : null}
										</li>
									);
								})}
							</ul>
						)}
					</>
				)}
			</div>
		</section>
	);
}
