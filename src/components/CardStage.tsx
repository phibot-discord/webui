"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { BackgroundOption } from "@/components/BackgroundPicker";
import { CardOptions, useNoteSetting } from "@/components/CardOptions";
import { type CardView, CardViewer } from "@/components/CardViewer";
import { useChartCatalog } from "@/components/ChartSearch";
import { defaultCardSize } from "@/components/card-shape";
import {
	ArrowSquareOut,
	ArrowsOut,
	CaretDown,
	DownloadSimple,
	ListMagnifyingGlass,
	ShareNetwork,
	SlidersHorizontal,
} from "@/components/icons";
import { PhiraSongPicker } from "@/components/PhiraSongPicker";
import { SongPicker } from "@/components/SongPicker";
import { useI18n } from "@/i18n/provider";
import type { CardStats } from "@/lib/card-stats";
import type { PhiraChartOption } from "@/lib/phira-account";
import { bumpCardReload } from "@/lib/save-refresh";
import { prepareShareImage } from "@/lib/share-image";
import type { CardStyle } from "@/phi/lib/card-styles";
import type {
	B30AvgColor,
	B30AvgKind,
	RankBandShow,
	RankScope,
} from "@/phi/lib/notes";
import {
	type B30Filter,
	type CardKind,
	clampCount,
	SONG_LEVELS,
	type SongLevel,
} from "@/server/card-kinds";

function setParam(key: string, value: string | undefined) {
	const url = new URL(window.location.href);
	if (value === undefined) url.searchParams.delete(key);
	else url.searchParams.set(key, value);
	window.history.replaceState(null, "", `${url.pathname}${url.search}`);
}

function fileSafe(s: string) {
	return (
		s
			.replace(/[\\/:*?"<>|#%\s]+/g, "_")
			.replace(/^_+|_+$/g, "")
			.slice(0, 60) || "player"
	);
}

function today() {
	const d = new Date();
	const p = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

type StageProps = {
	kind: CardKind;
	srcBase: string;
	player: string;
	rks: string;
	counted: boolean;
	initialCount: number;
	initialFilter?: B30Filter;
	tagProfile?: { on: boolean };
	b30Analysis?: { on: boolean };
	recordStats?: { on: boolean };
	stddevExcludeP3?: { on: boolean };
	persist?: boolean;
	backgrounds?: BackgroundOption[];
	hasBackgrounds?: boolean;
	initialBackground?: string;
	initialBackgroundLabel?: string;
	styles?: readonly CardStyle[];
	initialStyle?: CardStyle;
	initialPeer?: B30AvgKind;
	initialPeerColor?: B30AvgColor;
	initialRankScope?: RankScope;
	initialRankBandShow?: RankBandShow;
	initialPeerWait?: boolean;
	apiLookup?: { on: boolean };
	song?: { chart: string; level: SongLevel };
	phiraSong?: { chartId?: number; played: PhiraChartOption[] };
};

export function CardStage(props: StageProps) {
	if (props.phiraSong) {
		return <PhiraSongStage {...props} phiraSong={props.phiraSong} />;
	}
	if (props.song) return <SongStage {...props} song={props.song} />;
	return <StageBody {...props} />;
}

function PhiraSongStage(
	props: StageProps & {
		phiraSong: { chartId?: number; played: PhiraChartOption[] };
	},
) {
	const { m } = useI18n();
	const [chartId, setChartId] = useState<number | undefined>(
		props.phiraSong.chartId,
	);
	const [chartName, setChartName] = useState<string | undefined>(() => {
		if (props.phiraSong.chartId == null) return undefined;
		return props.phiraSong.played.find((c) => c.id === props.phiraSong.chartId)
			?.name;
	});

	const onPick = useCallback((picked: PhiraChartOption) => {
		setChartId(picked.id);
		setChartName(picked.name);
		setParam("chart", String(picked.id));
	}, []);

	return (
		<>
			<PhiraSongPicker
				played={props.phiraSong.played}
				chartId={chartId}
				onPick={onPick}
			/>
			{chartId != null ? (
				<StageBody
					{...props}
					phiraChartId={chartId}
					songName={chartName || `#${chartId}`}
				/>
			) : (
				<div className="card-empty">
					<ListMagnifyingGlass aria-hidden="true" size={36} />
					<h2>{m.phiraAccount.songEmptyTitle}</h2>
					<p>{m.phiraAccount.songEmpty}</p>
				</div>
			)}
		</>
	);
}

function SongStage(
	props: StageProps & { song: { chart: string; level: SongLevel } },
) {
	const { m } = useI18n();
	const catalog = useChartCatalog();
	const [chart, setChart] = useState(props.song.chart);
	const [picked, setLevel] = useState(props.song.level);
	const song =
		catalog.status === "ready"
			? catalog.list.find((s) => s.id === chart || s.id === `${chart}.0`)
			: undefined;
	const missing = Boolean(chart) && catalog.status === "ready" && !song;
	const level =
		song && !song.charts[picked]
			? (SONG_LEVELS.findLast((l) => song.charts[l]) ?? picked)
			: picked;

	useEffect(() => {
		if (!missing) return;
		setParam("chart", undefined);
		setParam("level", undefined);
	}, [missing]);

	const onChange = useCallback((nextChart: string, nextLevel: SongLevel) => {
		setChart(nextChart);
		setLevel(nextLevel);
		setParam("chart", nextChart);
		setParam("level", nextLevel);
	}, []);

	return (
		<>
			<SongPicker
				catalog={catalog}
				song={song}
				chart={missing ? "" : chart}
				level={level}
				onChange={onChange}
			/>
			{chart && !missing ? (
				<StageBody
					{...props}
					song={{ chart, level }}
					songName={`${song?.song ?? chart} ${level}`}
					hold={catalog.status === "loading"}
				/>
			) : (
				<div className="card-empty">
					<ListMagnifyingGlass aria-hidden="true" size={36} />
					<h2>{missing ? m.card.songNotFoundTitle : m.card.songEmptyTitle}</h2>
					<p>{missing ? m.card.songNotFound : m.card.songEmpty}</p>
				</div>
			)}
		</>
	);
}

function StageBody({
	kind,
	srcBase,
	player,
	rks,
	counted,
	initialCount,
	initialFilter,
	tagProfile,
	b30Analysis,
	recordStats,
	stddevExcludeP3,
	persist = false,
	backgrounds,
	hasBackgrounds = false,
	initialBackground = "",
	initialBackgroundLabel,
	styles,
	initialStyle = "classic",
	initialPeer,
	initialPeerColor = "blue",
	initialRankScope = "all",
	initialRankBandShow = "place",
	initialPeerWait = false,
	apiLookup,
	song,
	phiraChartId,
	songName,
	hold,
}: StageProps & {
	phiraChartId?: number;
	songName?: string;
	hold?: boolean;
}) {
	const { locale, m } = useI18n();
	const panelId = useId();
	const summaryId = useId();
	const [open, setOpen] = useState(false);
	const [count, setCount] = useState(initialCount);
	const [b30Filter, setB30Filter] = useState<B30Filter>(initialFilter ?? "all");
	const [stats, setStats] = useState<CardStats>();
	const [loaded, setLoaded] = useState<{ url: string; src: string }>();
	const [view, setView] = useState<CardView>();
	const [zoomRequest, setZoomRequest] = useState(0);
	const [canShare, setCanShare] = useState(false);
	const [shareFile, setShareFile] = useState<{
		url: string;
		name: string;
		file: File;
	}>();
	const [actionError, setActionError] = useState<string>();
	const sharing = useRef(false);
	const onFile = useCallback((url?: string, src?: string) => {
		setLoaded((prev) => {
			if (!url || !src) return undefined;
			return prev?.url === url && prev.src === src ? prev : { url, src };
		});
	}, []);

	const save = <T,>(body: (v: T) => object) => (persist ? body : undefined);
	const style = useNoteSetting<CardStyle>(
		initialStyle,
		styles
			? save((s: CardStyle) => ({ cardStyle: { kind, style: s } }))
			: undefined,
		{ onApply: (s) => setParam("style", s) },
	);
	const tags = useNoteSetting(
		tagProfile?.on ?? true,
		save((on: boolean) => ({ showTagAnalysis: on })),
	);
	const analysis = useNoteSetting(
		b30Analysis?.on ?? true,
		save((on: boolean) => ({ showB30Analysis: on })),
		{ onApply: () => bumpCardReload() },
	);
	const recStats = useNoteSetting(
		recordStats?.on ?? true,
		save((on: boolean) => ({ showRecordStats: on })),
	);
	const sdExcludeP3 = useNoteSetting(
		stddevExcludeP3?.on ?? false,
		save((on: boolean) => ({ stddevExcludeP3: on })),
	);
	const background = useNoteSetting(
		initialBackground,
		save((id: string) => ({ cardBackground: id })),
		{ onApply: () => bumpCardReload() },
	);
	const peer = useNoteSetting<B30AvgKind>(
		initialPeer ?? "all",
		save((k: B30AvgKind) => ({ b30AvgKind: k })),
		{ onApply: () => bumpCardReload() },
	);
	const peerColor = useNoteSetting<B30AvgColor>(
		initialPeerColor,
		save((c: B30AvgColor) => ({ b30AvgColor: c })),
		{ onApply: () => bumpCardReload() },
	);
	const rankScope = useNoteSetting<RankScope>(
		initialRankScope,
		save((s: RankScope) => ({ rankScope: s })),
		{ onApply: () => bumpCardReload() },
	);
	const rankBandShow = useNoteSetting<RankBandShow>(
		initialRankBandShow,
		save((s: RankBandShow) => ({ rankBandShow: s })),
		{ onApply: () => bumpCardReload() },
	);
	const peerWait = useNoteSetting(
		initialPeerWait,
		save((on: boolean) => ({ peerWait: on })),
		{ onApply: () => bumpCardReload() },
	);
	const apiUsage = useNoteSetting(
		apiLookup?.on ?? true,
		save((on: boolean) => ({ allowApiUsage: on })),
		{ onApply: () => bumpCardReload() },
	);

	const onCount = useCallback((next: number) => {
		const n = clampCount(String(next));
		setCount(n);
		setParam("count", String(n));
	}, []);

	const onB30Filter = useCallback((next: B30Filter) => {
		setB30Filter(next);
		setParam("filter", next === "all" ? undefined : next);
	}, []);

	const u = new URL(srcBase, "http://local.invalid");
	if (counted) u.searchParams.set("count", String(count));
	if (initialFilter !== undefined && b30Filter !== "all") {
		u.searchParams.set("filter", b30Filter);
	}
	u.searchParams.set("locale", locale);
	if (tagProfile) u.searchParams.set("tags", tags.applied ? "1" : "0");
	if (recordStats) u.searchParams.set("stats", recStats.applied ? "1" : "0");
	if (stddevExcludeP3) {
		u.searchParams.set("sdp3", sdExcludeP3.applied ? "1" : "0");
	}
	if (styles) u.searchParams.set("style", style.applied);
	if (song) {
		u.searchParams.set("chart", song.chart);
		u.searchParams.set("level", song.level);
	} else if (phiraChartId != null) {
		u.searchParams.set("chart", String(phiraChartId));
	}
	const src = `${u.pathname}${u.search}`;

	const titles: Partial<Record<CardKind, string>> = m.card.titles;
	const title = titles[kind] ?? kind;
	const name = songName
		? m.card.songTitle
				.replaceAll("{title}", title)
				.replaceAll("{song}", songName)
		: title;
	const alt = m.card.alt
		.replaceAll("{name}", name)
		.replaceAll("{player}", player)
		.replaceAll("{rks}", rks);
	const filename = [
		fileSafe(player),
		kind,
		initialFilter !== undefined && b30Filter !== "all" ? b30Filter : "",
		styles && style.applied !== "classic" ? style.applied : "",
		song
			? `${fileSafe(song.chart)}-${song.level}`
			: phiraChartId != null
				? `phira-${phiraChartId}`
				: "",
		today(),
	]
		.filter(Boolean)
		.join("-")
		.concat(".webp");
	const size =
		view?.width && view.height
			? m.card.size
					.replaceAll("{w}", String(view.width))
					.replaceAll("{h}", String(view.height))
			: "";
	const summary = [
		styles ? m.card.styleNames[style.applied] : "",
		initialFilter !== undefined && b30Filter !== "all"
			? m.card.b30FilterNames[b30Filter]
			: "",
		counted ? `${m.card.charts} ${count}` : "",
		size,
	]
		.filter(Boolean)
		.join(" · ");
	const shape = styles ? style.applied : "classic";

	useEffect(() => {
		try {
			const probe = new File([new Uint8Array(1)], "card.jpg", {
				type: "image/jpeg",
			});
			setCanShare(
				typeof navigator.canShare === "function" &&
					navigator.canShare({ files: [probe] }),
			);
		} catch {
			setCanShare(false);
		}
	}, []);

	useEffect(() => {
		if (!canShare || !loaded) return;
		let dead = false;
		let idle: number | undefined;
		let timer: number | undefined;
		const prepare = () => {
			prepareShareImage(loaded.url, filename).then(
				(file) => {
					if (!dead) setShareFile({ url: loaded.url, name: filename, file });
				},
				() => undefined,
			);
		};
		if (typeof window.requestIdleCallback === "function") {
			idle = window.requestIdleCallback(prepare, { timeout: 2_000 });
		} else {
			timer = window.setTimeout(prepare, 250);
		}
		return () => {
			dead = true;
			if (idle !== undefined) window.cancelIdleCallback(idle);
			window.clearTimeout(timer);
		};
	}, [canShare, loaded, filename]);

	const readyFile =
		loaded && shareFile?.url === loaded.url && shareFile.name === filename
			? shareFile.file
			: undefined;

	async function share() {
		if (!readyFile || sharing.current) return;
		sharing.current = true;
		setActionError(undefined);
		try {
			await navigator.share({
				files: [readyFile],
				title: `${name} · ${player}`,
			});
		} catch (err) {
			if (err instanceof Error && err.name === "AbortError") return;
			setActionError(m.card.shareFailed);
		} finally {
			sharing.current = false;
		}
	}

	return (
		<section className="card-stage" aria-labelledby={`${panelId}-h`}>
			<h2 className="sr-only" id={`${panelId}-h`}>
				{name}
			</h2>
			<div className="card-toolbar">
				<div className="card-toolbar-main">
					<button
						type="button"
						className="btn btn-ghost card-options-toggle"
						aria-expanded={open}
						aria-controls={panelId}
						aria-describedby={summary ? summaryId : undefined}
						onClick={() => setOpen((v) => !v)}
					>
						<SlidersHorizontal aria-hidden="true" size={18} />
						{m.card.options}
						<CaretDown className="btn-caret" aria-hidden="true" size={14} />
					</button>
					{summary ? (
						<span className="card-summary" id={summaryId}>
							{summary}
						</span>
					) : null}
				</div>
				<div className="card-actions">
					{canShare ? (
						<button
							type="button"
							className="btn btn-ghost"
							aria-disabled={!readyFile || undefined}
							onClick={() => void share()}
						>
							<ShareNetwork aria-hidden="true" size={18} />
							<span className="btn-label">{m.card.share}</span>
						</button>
					) : null}
					{loaded ? (
						<a className="btn btn-ghost" href={loaded.url} download={filename}>
							<DownloadSimple aria-hidden="true" size={18} />
							<span className="btn-label">{m.card.download}</span>
						</a>
					) : (
						<button
							type="button"
							className="btn btn-ghost"
							aria-disabled="true"
						>
							<DownloadSimple aria-hidden="true" size={18} />
							<span className="btn-label">{m.card.download}</span>
						</button>
					)}
					<span className="card-actions-sep" aria-hidden="true" />
					<button
						type="button"
						className="btn btn-ghost card-view-action"
						aria-haspopup="dialog"
						aria-disabled={!view || undefined}
						title={m.card.zoom}
						onClick={() => {
							if (view) setZoomRequest((n) => n + 1);
						}}
					>
						<ArrowsOut aria-hidden="true" size={18} />
						<span className="btn-label">{m.card.fullScreen}</span>
					</button>
					{view ? (
						<a
							className="btn btn-ghost card-view-action"
							href={view.url}
							target="_blank"
							rel="noopener"
							title={size ? `${m.card.openFull} · ${size}` : m.card.openFull}
						>
							<ArrowSquareOut aria-hidden="true" size={18} />
							<span className="btn-label">{m.card.original}</span>
						</a>
					) : (
						<button
							type="button"
							className="btn btn-ghost card-view-action"
							aria-disabled="true"
							title={m.card.openFull}
						>
							<ArrowSquareOut aria-hidden="true" size={18} />
							<span className="btn-label">{m.card.original}</span>
						</button>
					)}
				</div>
			</div>
			{actionError ? (
				<p className="field-error card-share-error" role="alert">
					{actionError}
				</p>
			) : null}
			<div className="card-options-panel" id={panelId} hidden={!open}>
				<CardOptions
					kind={kind}
					styles={styles}
					style={style}
					count={counted ? count : undefined}
					onCount={counted ? onCount : undefined}
					b30Filter={initialFilter !== undefined ? b30Filter : undefined}
					onB30Filter={initialFilter !== undefined ? onB30Filter : undefined}
					backgrounds={persist ? backgrounds : undefined}
					hasBackgrounds={persist && (hasBackgrounds || Boolean(backgrounds))}
					loadBackgrounds={open}
					backgroundLabel={initialBackgroundLabel}
					background={
						persist && (backgrounds || hasBackgrounds) ? background : undefined
					}
					tags={tagProfile ? tags : undefined}
					b30Analysis={persist && b30Analysis ? analysis : undefined}
					recordStats={recordStats ? recStats : undefined}
					stddevExcludeP3={stddevExcludeP3 ? sdExcludeP3 : undefined}
					peer={persist && initialPeer ? peer : undefined}
					peerColor={persist && initialPeer ? peerColor : undefined}
					rankScope={persist && initialPeer ? rankScope : undefined}
					rankBandShow={persist && initialPeer ? rankBandShow : undefined}
					peerWait={persist && initialPeer ? peerWait : undefined}
					apiLookup={persist && apiLookup ? apiUsage : undefined}
					stats={stats}
					diagnostics={persist}
				/>
			</div>
			<CardViewer
				src={src}
				alt={alt}
				name={name}
				sizeKey={`${kind}:${shape}:${counted ? count : ""}`}
				defaultSize={defaultCardSize(kind, shape)}
				hold={hold}
				onStats={setStats}
				onFile={onFile}
				onView={setView}
				zoomRequest={zoomRequest}
			/>
		</section>
	);
}
