"use client";

import { useSearchParams } from "next/navigation";
import {
	Suspense,
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { useFullscreen } from "@/components/CutControls";
import {
	CornersIn,
	CornersOut,
	FastForward,
	FilmStrip,
	Pause,
	Play,
	Rewind,
	SlidersHorizontal,
	SpeakerHigh,
	SpeakerSlash,
	X,
} from "@/components/icons";
import { SegRadio } from "@/components/SegRadio";
import { useI18n } from "@/i18n/provider";
import { saveBlob, shownVersion, versionSpan } from "@/lib/apk-version";
import { COMBO_MIN, COMBO_WORD, WATERMARK } from "@/lib/chart-player/base";
import {
	densityOf,
	type Hardest,
	hardestWindow,
} from "@/lib/chart-player/density";
import type { FirstPlaySource } from "@/lib/chart-player/firstplay/types";
import type { CaptionText } from "@/lib/chart-player/gl";
import {
	CHORD_KEY,
	COMBO_KEY,
	FIRSTPLAY_KEY,
	loadedPlayerModule,
	MIX_KEY,
	NOISE_KEY,
	type PlayerModule,
	playerModule,
	SIZE_KEY,
	SIZE_MAX,
	SIZE_MIN,
	storedMix,
	storedNumber,
	VOLUME_KEY,
	VOLUME_MAX,
} from "@/lib/chart-player/host";
import {
	linkAddress,
	PREVIEW_ANCHOR,
	type PreviewLink,
	readLink,
} from "@/lib/chart-player/link";
import {
	type Loop,
	loopBand,
	loopOf,
	withEnd,
	withStart,
} from "@/lib/chart-player/loop";
import type { AudioState, ChartPlayer } from "@/lib/chart-player/player";
import { readLocal, writeLocal } from "@/lib/local-store";
import { fill } from "@/phi/lib/card-i18n";
import type { PreviewVersion } from "@/server/song-assets";

type PreviewLevel = PreviewVersion["levels"][number];

type Phase = "idle" | "loading" | "ready" | "failed" | "nogl";
type FirstState = "off" | "loading" | "on" | "failed";
type VideoState =
	| { state: "idle" }
	| { state: "rendering"; progress: number }
	| { state: "done" }
	| { state: "failed" };

const SKIP = 5;
const DENSITY_BINS = 160;
const HARD_WINDOW = 10;
const LEAD_IN = 1;
const LOOP_END_SLACK = 0.05;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5];
const HIT_KINDS = ["tap", "drag", "flick"] as const;
const DEFAULT_MIX = [1, 1, 1];

function clock(s: number): string {
	const v = Math.max(0, Math.floor(s));
	return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`;
}

function levelLabel(rank: string): string {
	return rank.replaceAll("_", " ");
}

function pickRank(levels: PreviewLevel[], want: string): string {
	return levels.some((l) => l.rank === want)
		? want
		: (levels.at(-1)?.rank ?? "");
}

function startRank(
	levels: PreviewLevel[],
	top: string,
	want: string | undefined,
): string {
	return want && levels.some((l) => l.rank === want)
		? want
		: pickRank(levels, top);
}

function firstPlaysFor(
	plays: readonly FirstPlaySource[] | undefined,
	tree: PreviewVersion["tree"] | undefined,
	rank: string,
): FirstPlaySource[] {
	if (!plays || tree !== "current") return [];
	return plays.filter((s) => s.play.levels.includes(rank));
}

function pickFirstPlay(
	matches: readonly FirstPlaySource[],
	id: string | null,
): FirstPlaySource | null {
	return matches.find((s) => s.play.id === id) ?? matches[0] ?? null;
}

function playLabel(labels: Record<string, string>, id: string): string {
	const known = labels[id];
	if (known) return known;
	const words = id.replaceAll("-", " ");
	return words.charAt(0).toUpperCase() + words.slice(1);
}

function isField(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLElement &&
		Boolean(target.closest("select, input, textarea, button, a, dialog"))
	);
}

function pct(v: number): string {
	return `${Math.round(v * 100)}%`;
}

function PreviewLinkFromUrl({
	onLink,
}: {
	onLink: (link: PreviewLink) => void;
}) {
	const sp = useSearchParams();
	const applied = useRef(false);
	useEffect(() => {
		if (applied.current) return;
		applied.current = true;
		const rec: Record<string, string> = {};
		sp.forEach((v, k) => {
			if (!(k in rec)) rec[k] = v;
		});
		const parsed = readLink(rec);
		if (parsed) onLink(parsed);
	}, [sp, onLink]);
	return null;
}

export function ChartPreview({
	title,
	versions,
	cover,
	top,
	constants,
	link,
	firstPlays,
}: {
	title: string;
	versions: PreviewVersion[];
	cover?: string;
	top: string;
	constants?: Record<string, number>;
	link?: PreviewLink;
	firstPlays?: FirstPlaySource[];
}) {
	const { m, locale } = useI18n();
	const t = m.chartPlayer;
	const ids = useId();
	const [versionId, setVersionId] = useState(
		() =>
			(versions.find((v) => v.id === link?.version) ?? versions[0])?.id ?? "",
	);
	const version = versions.find((v) => v.id === versionId) ?? versions[0];
	const levels = version?.levels ?? [];
	const [rank, setRank] = useState(() => startRank(levels, top, link?.rank));
	const [linked, setLinked] = useState<PreviewLink | null>(() => {
		if (!link) return null;
		const shown: PreviewLink = {
			...(link.rank === rank ? { rank } : {}),
			...(link.at !== undefined ? { at: link.at } : {}),
			...(link.loop ? { loop: link.loop } : {}),
		};
		return Object.keys(shown).length ? shown : null;
	});
	const applyUrlLink = useCallback(
		(parsed: PreviewLink) => {
			const nextVer =
				versions.find((v) => v.id === parsed.version) ?? versions[0];
			const nextLevels = nextVer?.levels ?? [];
			const nextRank = startRank(nextLevels, top, parsed.rank);
			if (nextVer) setVersionId(nextVer.id);
			setRank(nextRank);
			const shown: PreviewLink = {
				...(parsed.rank === nextRank ? { rank: nextRank } : {}),
				...(parsed.at !== undefined ? { at: parsed.at } : {}),
				...(parsed.loop ? { loop: parsed.loop } : {}),
			};
			setLinked(Object.keys(shown).length ? shown : null);
		},
		[versions, top],
	);
	const linkedRef = useRef<PreviewLink | null>(null);
	linkedRef.current = linked;
	useEffect(() => {
		const onSeek = (e: Event) => {
			const d = (e as CustomEvent<PreviewLink>).detail;
			if (!d) return;
			applyUrlLink(d);
			if (
				d.at !== undefined &&
				player.current &&
				(!d.version || d.version === versionId) &&
				(!d.rank || d.rank === rank)
			) {
				player.current.seek(d.at + player.current.preRoll);
			}
		};
		window.addEventListener("phi:preview-seek", onSeek);
		return () => window.removeEventListener("phi:preview-seek", onSeek);
	}, [applyUrlLink, versionId, rank]);
	const [linkDone, setLinkDone] = useState(false);
	const linkTimer = useRef<number | undefined>(undefined);
	const level = levels.find((l) => l.rank === rank) ?? levels[0];
	const versionLabel = (v: PreviewVersion) => {
		if (v.tree === "current") return t.current;
		if (v.tree === "fools") return t.fools;
		if (v.tree === "removed") {
			const from = v.levels.find((l) => l.from)?.from;
			return from
				? fill(t.removedFrom, { version: shownVersion(from) })
				: t.removed;
		}
		return versionSpan(v.versions?.length ? v.versions : v.rev ? [v.rev] : []);
	};
	const [phase, setPhase] = useState<Phase>("idle");
	const [caption, setCaption] = useState<CaptionText | null>(null);
	const [audio, setAudio] = useState<AudioState | null>(null);
	const [playing, setPlaying] = useState(false);
	const [volume, setVolume] = useState(1);
	const [muted, setMuted] = useState(false);
	const [mix, setMix] = useState<number[]>(DEFAULT_MIX);
	const [chords, setChords] = useState(false);
	const [comboOn, setComboOn] = useState(true);
	const [speed, setSpeed] = useState(1);
	const [noise, setNoise] = useState(true);
	const [noteSize, setNoteSize] = useState(1);
	const [hasNoise, setHasNoise] = useState(false);
	const [timing, setTiming] = useState<ChartPlayer["timing"]>(null);
	const [canVideo, setCanVideo] = useState(false);
	const [video, setVideo] = useState<VideoState>({ state: "idle" });
	const [loop, setLoop] = useState<Loop | null>(null);
	const [looping, setLooping] = useState(false);
	const [firstOn, setFirstOn] = useState(false);
	const [firstPick, setFirstPick] = useState<string | null>(null);
	const [firstState, setFirstState] = useState<FirstState>("off");
	const [fxActive, setFxActive] = useState(false);
	const firstWant = useRef({ on: false, pick: null as string | null });
	firstWant.current = { on: firstOn, pick: firstPick };
	const firstJob = useRef(0);
	const loopRef = useRef<Loop | null>(null);
	loopRef.current = looping ? loop : null;
	const loopNow = useRef<Loop | null>(null);
	loopNow.current = loop;
	const videoAbort = useRef<AbortController | null>(null);
	const settings = useRef({
		hit: 1,
		mix: DEFAULT_MIX,
		chords: false,
		combo: true,
		noise: true,
		size: 1,
		speed: 1,
	});
	const [duration, setDuration] = useState(0);
	const timingNow = useRef<ChartPlayer["timing"]>(null);
	timingNow.current = timing;
	const box = useRef<HTMLDivElement>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	const seekBar = useRef<HTMLInputElement>(null);
	const time = useRef<HTMLSpanElement>(null);
	const dialog = useRef<HTMLDialogElement>(null);
	const player = useRef<ChartPlayer | null>(null);
	const dragging = useRef(false);
	const autoplay = useRef(false);
	const shown = useRef({ sec: -1, dur: -1, bar: -1 });
	const comboEl = useRef<HTMLSpanElement | null>(null);
	const comboNow = useRef(0);
	const fullscreen = useFullscreen(box);
	const poster = level?.source.cover ?? cover;

	useEffect(() => () => window.clearTimeout(linkTimer.current), []);

	useEffect(() => {
		const el = box.current;
		if (!el) return;
		const io = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					io.disconnect();
					void playerModule().catch(() => undefined);
				}
			},
			{ rootMargin: "600px" },
		);
		io.observe(el);
		return () => io.disconnect();
	}, []);

	useEffect(
		() => () => {
			player.current?.dispose();
			player.current = null;
		},
		[],
	);

	useEffect(() => {
		setCanVideo("VideoEncoder" in window && "OfflineAudioContext" in window);
	}, []);

	useEffect(() => () => videoAbort.current?.abort(), []);

	useEffect(() => {
		if (readLocal(CHORD_KEY) === "1") setChords(true);
		if (readLocal(COMBO_KEY) === "0") setComboOn(false);
		if (readLocal(NOISE_KEY) === "0") setNoise(false);
		if (readLocal(FIRSTPLAY_KEY) === "1") setFirstOn(true);
		const saved = storedNumber(VOLUME_KEY, 0, VOLUME_MAX);
		if (saved !== null) setVolume(saved);
		const size = storedNumber(SIZE_KEY, SIZE_MIN, SIZE_MAX);
		if (size !== null) setNoteSize(size);
		setMix(storedMix() ?? DEFAULT_MIX);
	}, []);

	useEffect(() => {
		settings.current.chords = chords;
		player.current?.setChordColors(chords);
	}, [chords]);

	useEffect(() => {
		settings.current.combo = comboOn;
		player.current?.setCombo(comboOn);
	}, [comboOn]);

	useEffect(() => {
		settings.current.noise = noise;
		player.current?.setNoise(noise);
	}, [noise]);

	useEffect(() => {
		settings.current.hit = muted ? 0 : volume;
		player.current?.setHitVolume(settings.current.hit);
	}, [volume, muted]);

	useEffect(() => {
		settings.current.mix = mix;
		mix.forEach((v, k) => {
			player.current?.setHitMix(k, v);
		});
	}, [mix]);

	useEffect(() => {
		settings.current.size = noteSize;
		player.current?.setNoteScale(noteSize);
	}, [noteSize]);

	useEffect(() => {
		settings.current.speed = speed;
		player.current?.setSpeed(speed);
	}, [speed]);

	const strip = useMemo(() => {
		if (!timing || !(duration > 0)) return null;
		const { bins, peak } = densityOf(
			timing.times,
			timing.offset,
			duration,
			DENSITY_BINS,
			timing.weights,
		);
		if (!peak) return null;
		const w = 100 / bins.length;
		let bars = "";
		bins.forEach((v, i) => {
			if (!v) return;
			const h = Math.max(0.6, (v / peak) * 10);
			bars += `M${(i * w).toFixed(2)} 10h${w.toFixed(2)}v-${h.toFixed(2)}h-${w.toFixed(2)}z`;
		});
		let noise = "";
		for (const [a, b] of timing.spans) {
			const x0 = Math.max(0, ((a + timing.offset) / duration) * 100);
			const x1 = Math.min(100, ((b + timing.offset) / duration) * 100);
			if (x1 > x0)
				noise += `M${x0.toFixed(2)} 0h${(x1 - x0).toFixed(2)}v10h-${(x1 - x0).toFixed(2)}z`;
		}
		return { bars, noise };
	}, [timing, duration]);
	const hardest = useMemo<Hardest | null>(
		() =>
			timing
				? hardestWindow(
						timing.times,
						timing.weights,
						timing.spans,
						timing.offset,
						HARD_WINDOW,
					)
				: null,
		[timing],
	);

	const onTime = useCallback((pos: number, dur: number) => {
		const l = loopRef.current;
		if (l && !dragging.current && pos >= Math.min(l[1], dur - LOOP_END_SLACK)) {
			player.current?.seek(l[0]);
			return;
		}
		const s = shown.current;
		const bar = seekBar.current;
		if (bar && !dragging.current && Math.abs(pos - s.bar) >= dur / 1200) {
			s.bar = pos;
			bar.value = String(pos);
		}
		const sec = Math.floor(pos);
		const whole = Math.round(dur);
		if (whole !== s.dur) setDuration(dur);
		if (sec !== s.sec || whole !== s.dur) {
			s.sec = sec;
			s.dur = whole;
			if (time.current)
				time.current.textContent = `${clock(pos)} / ${clock(dur)}`;
			bar?.setAttribute("aria-valuetext", `${clock(pos)} / ${clock(dur)}`);
		}
	}, []);

	const paintCombo = useCallback(() => {
		const el = comboEl.current;
		if (!el) return;
		const n = comboNow.current;
		const show = n >= COMBO_MIN;
		el.toggleAttribute("data-show", show);
		const count = el.firstElementChild;
		if (show && count) count.textContent = String(n);
	}, []);

	const comboRef = useCallback(
		(el: HTMLSpanElement | null) => {
			comboEl.current = el;
			paintCombo();
		},
		[paintCombo],
	);

	const onCombo = useCallback(
		(n: number) => {
			comboNow.current = n;
			paintCombo();
		},
		[paintCombo],
	);

	const applyLink = useCallback((p: ChartPlayer) => {
		const want = linkedRef.current;
		if (!want) return;
		linkedRef.current = null;
		setLinked(null);
		const length = p.duration;
		const pre = p.preRoll;
		const range = want.loop
			? loopOf(want.loop[0] + pre, want.loop[1] + pre, length)
			: null;
		if (range) {
			setLoop(range);
			setLooping(true);
			p.seek(range[0]);
		} else if (
			want.at !== undefined &&
			want.at + pre < length - LOOP_END_SLACK
		) {
			p.seek(want.at + pre);
		}
	}, []);

	const dropLink = () => {
		linkedRef.current = null;
		setLinked(null);
	};

	const onAudio = useCallback(
		(state: AudioState) => {
			setAudio(state);
			if (state.kind === "loading") return;
			const p = player.current;
			if (p && autoplay.current && p.ready) {
				autoplay.current = false;
				applyLink(p);
				p.play();
			}
		},
		[applyLink],
	);

	const create = (mod: PlayerModule): ChartPlayer | null => {
		const el = canvas.current;
		if (!el) return null;
		try {
			const p = new mod.ChartPlayer(el, {
				onTime,
				onPlaying: setPlaying,
				onAudio,
				onCombo,
			});
			const s = settings.current;
			p.setHitVolume(s.hit);
			s.mix.forEach((v, k) => {
				p.setHitMix(k, v);
			});
			p.setChordColors(s.chords);
			p.setCombo(s.combo);
			p.setSpeed(s.speed);
			p.setNoise(s.noise);
			p.setNoteScale(s.size);
			return p;
		} catch {
			setPhase("nogl");
			return null;
		}
	};

	const syncFirst = (p: ChartPlayer) => {
		setFxActive(p.firstPlayActive);
		const next = p.timing;
		const before = timingNow.current;
		const shift = next && before ? next.offset - before.offset : 0;
		timingNow.current = next;
		setTiming(next);
		shown.current.dur = -1;
		setDuration(p.duration);
		const was = loopNow.current;
		if (shift && was) {
			const moved = loopOf(was[0] + shift, was[1] + shift, p.duration);
			loopNow.current = moved;
			setLoop(moved);
			if (!moved) setLooping(false);
		}
	};

	const applyFirst = async (
		p: ChartPlayer,
		source: FirstPlaySource | null,
		level: string,
	): Promise<void> => {
		if (!source && !p.firstPlayActive) {
			++firstJob.current;
			setFirstState("off");
			void p.setFirstPlay(null);
			return;
		}
		const job = ++firstJob.current;
		setFirstState(source ? "loading" : "off");
		let state: FirstState = source ? "on" : "off";
		try {
			await p.setFirstPlay(source ? { ...source, level, lang: locale } : null);
		} catch {
			state = source ? "failed" : "off";
		}
		if (job !== firstJob.current || player.current !== p) return;
		setFirstState(state);
		syncFirst(p);
	};

	const captionFor = (want: PreviewLevel, tree: PreviewVersion["tree"]) => {
		const c = tree === "fools" ? undefined : constants?.[want.rank];
		const name = levelLabel(want.rank);
		return {
			title,
			level: c !== undefined ? `${name} Lv.${c.toFixed(1)}` : name,
		};
	};

	const open = async (want: PreviewLevel, tree: PreviewVersion["tree"]) => {
		setPhase("loading");
		setTiming(null);
		setLoop(null);
		setLooping(false);
		let p = player.current;
		if (!p) {
			const mod =
				loadedPlayerModule() ?? (await playerModule().catch(() => null));
			if (!mod) {
				setPhase("failed");
				return;
			}
			p = create(mod);
			if (!p) return;
			player.current = p;
			autoplay.current = true;
		}
		p.unlock();
		const text = captionFor(want, tree);
		setCaption(text);
		p.setCaption(text);
		const backdrop = want.source.cover ?? cover;
		if (backdrop) void p.loadBackdrop(backdrop);
		let music: Promise<boolean>;
		try {
			const got = await p.loadSource(want.source);
			if (!got) return;
			music = got.music;
		} catch {
			p.pause();
			setPhase("failed");
			return;
		}
		setHasNoise(p.hasNoise);
		setFxActive(p.firstPlayActive);
		setTiming(p.timing);
		setPhase("ready");
		const wish = firstWant.current;
		const visuals = applyFirst(
			p,
			wish.on
				? pickFirstPlay(firstPlaysFor(firstPlays, tree, want.rank), wish.pick)
				: null,
			want.rank,
		);
		await Promise.all([music, visuals]);
		if (autoplay.current && player.current === p) {
			autoplay.current = false;
			applyLink(p);
			p.play();
		}
	};

	const pick = (next: string) => {
		dropLink();
		setRank(next);
		const want = levels.find((l) => l.rank === next);
		if (want && player.current && version) void open(want, version.tree);
	};

	const pickVersion = (id: string) => {
		const next = versions.find((v) => v.id === id);
		if (!next) return;
		dropLink();
		setVersionId(id);
		const r = pickRank(next.levels, rank);
		setRank(r);
		const want = next.levels.find((l) => l.rank === r);
		if (want && player.current) void open(want, next.tree);
	};

	const toggleLoop = () => {
		const p = player.current;
		if (!p) return;
		dropLink();
		if (looping) {
			setLooping(false);
			return;
		}
		const next =
			loop ??
			(hardest
				? loopOf(hardest.start - LEAD_IN, hardest.start + HARD_WINDOW, duration)
				: withStart(
						null,
						Number(seekBar.current?.value ?? 0),
						HARD_WINDOW,
						duration,
					));
		if (!next) return;
		setLoop(next);
		setLooping(true);
		const at = Number(seekBar.current?.value ?? 0);
		if (at < next[0] || at >= next[1]) p.seek(next[0]);
	};

	const markLoop = (edge: "start" | "end") => {
		if (!player.current) return;
		dropLink();
		const at = Number(seekBar.current?.value ?? 0);
		const next =
			edge === "start"
				? withStart(loop, at, HARD_WINDOW, duration)
				: withEnd(loop, at, HARD_WINDOW, duration);
		if (!next) return;
		setLoop(next);
		setLooping(true);
	};

	const makeVideo = async () => {
		const p = player.current;
		if (!p || videoAbort.current) return;
		const ac = new AbortController();
		videoAbort.current = ac;
		setVideo({ state: "rendering", progress: 0 });
		try {
			const blob = await p.exportVideo({
				width: 1920,
				height: 1080,
				fps: 60,
				signal: ac.signal,
				onProgress: (done) => setVideo({ state: "rendering", progress: done }),
			});
			saveBlob(blob, `${title} ${rank}.mp4`.replace(/[\\/:*?"<>|]/g, "_"));
			setVideo({ state: "done" });
		} catch {
			setVideo(ac.signal.aborted ? { state: "idle" } : { state: "failed" });
		} finally {
			videoAbort.current = null;
		}
	};

	const setKind = (k: number, v: number) => {
		const next = mix.map((x, i) => (i === k ? v : x));
		setMix(next);
		writeLocal(MIX_KEY, next.join(","));
	};

	const reset = () => {
		setVolume(1);
		setMuted(false);
		setMix(DEFAULT_MIX);
		setChords(false);
		setComboOn(true);
		setNoise(true);
		setNoteSize(1);
		writeLocal(VOLUME_KEY, "1");
		writeLocal(MIX_KEY, DEFAULT_MIX.join(","));
		writeLocal(CHORD_KEY, "0");
		writeLocal(COMBO_KEY, "1");
		writeLocal(NOISE_KEY, "1");
		writeLocal(SIZE_KEY, "1");
	};

	const ready = phase === "ready";
	const firstMatches = firstPlaysFor(firstPlays, version?.tree, rank);
	const firstSource = pickFirstPlay(firstMatches, firstPick);
	const firstFailed = firstOn && firstState === "failed";

	const toggleFirst = () => {
		const next = !firstOn;
		setFirstOn(next);
		firstWant.current = { on: next, pick: firstPick };
		writeLocal(FIRSTPLAY_KEY, next ? "1" : "0");
		const p = player.current;
		if (p && ready) void applyFirst(p, next ? firstSource : null, rank);
	};

	const pickFirst = (id: string) => {
		setFirstPick(id);
		firstWant.current = { on: firstOn, pick: id };
		const p = player.current;
		if (p && ready && firstOn) {
			void applyFirst(p, pickFirstPlay(firstMatches, id), rank);
		}
	};

	const retryFirst = () => {
		const p = player.current;
		if (p && ready && firstOn) void applyFirst(p, firstSource, rank);
	};

	const label = fill(t.canvas, { title, level: rank });
	const loud = !muted && volume > 0;
	const linkedNote =
		linked && phase === "idle"
			? fill(t.linked, {
					what: [
						linked.rank ? levelLabel(linked.rank) : "",
						linked.loop
							? fill(t.linkedLoop, {
									from: clock(linked.loop[0]),
									to: clock(linked.loop[1]),
								})
							: linked.at !== undefined
								? fill(t.linkedAt, { at: clock(linked.at) })
								: "",
					]
						.filter(Boolean)
						.join(t.linkedSep),
				})
			: "";
	const copyLink = async () => {
		window.clearTimeout(linkTimer.current);
		const pre = player.current?.preRoll ?? 0;
		const here: PreviewLink = {
			rank,
			...(version && version.id !== versions[0]?.id
				? { version: version.id }
				: {}),
			...(ready
				? looping && loop
					? {
							loop: [Math.max(0, loop[0] - pre), Math.max(0, loop[1] - pre)],
						}
					: { at: Math.max(0, Number(seekBar.current?.value ?? 0) - pre) }
				: {}),
		};
		try {
			await navigator.clipboard.writeText(
				linkAddress(
					`${window.location.origin}${window.location.pathname}`,
					here,
				),
			);
			setLinkDone(true);
			linkTimer.current = window.setTimeout(() => setLinkDone(false), 2000);
		} catch {
			setLinkDone(false);
		}
	};
	const loadingText =
		phase === "loading"
			? t.loadingChart
			: ready && audio?.kind === "loading" && !playing
				? fill(t.loadingAudio, { p: Math.round(audio.progress * 100) })
				: ready && firstOn && firstState === "loading" && !playing
					? t.firstPlayLoading
					: "";

	return (
		<section
			id={PREVIEW_ANCHOR}
			className="song-section cp-section"
			aria-labelledby={`${ids}-h`}
		>
			<Suspense fallback={null}>
				{!link ? <PreviewLinkFromUrl onLink={applyUrlLink} /> : null}
			</Suspense>
			<h2 id={`${ids}-h`}>{t.title}</h2>
			<p className="field-hint">{t.lede}</p>
			{versions.length > 1 ? (
				<div className="field cp-version">
					<label htmlFor={`${ids}-ver`}>{t.version}</label>
					<select
						id={`${ids}-ver`}
						value={version?.id}
						onChange={(event) => pickVersion(event.currentTarget.value)}
					>
						{versions.map((v) => (
							<option key={v.id} value={v.id}>
								{versionLabel(v)}
							</option>
						))}
					</select>
				</div>
			) : null}
			{levels.length > 1 ? (
				<SegRadio
					className="song-level-pick"
					legend={t.level}
					value={rank}
					options={levels.map((l) => ({
						value: l.rank,
						label: levelLabel(l.rank),
					}))}
					onChange={pick}
				/>
			) : null}
			{/* biome-ignore lint/a11y/useSemanticElements: a player around the stage and its controls, not a form, so a labelled group */}
			<div
				ref={box}
				className="cp"
				role="group"
				aria-label={label}
				aria-describedby={`${ids}-keys`}
				onKeyDown={(event) => {
					const p = player.current;
					if (event.altKey || event.ctrlKey || event.metaKey) return;
					if (!p || !ready || dialog.current?.open || isField(event.target))
						return;
					if (event.key === " " || event.key === "k") {
						event.preventDefault();
						p.toggle();
					} else if (event.key === "ArrowLeft") {
						event.preventDefault();
						p.skip(-SKIP);
					} else if (event.key === "ArrowRight") {
						event.preventDefault();
						p.skip(SKIP);
					} else if (event.key === "l") {
						event.preventDefault();
						toggleLoop();
					} else if (event.key === "[") {
						event.preventDefault();
						markLoop("start");
					} else if (event.key === "]") {
						event.preventDefault();
						markLoop("end");
					} else if (event.key === "f" && fullscreen.canFull) {
						event.preventDefault();
						fullscreen.toggleFull();
					}
				}}
			>
				<div className="cp-stage" data-phase={phase}>
					<canvas
						ref={canvas}
						className="cp-canvas"
						tabIndex={ready ? 0 : -1}
						role="img"
						aria-label={label}
						onClick={() => {
							if (ready) player.current?.toggle();
						}}
					/>
					{phase === "loading" || phase === "ready" ? (
						<div className="cp-labels" aria-hidden="true">
							{comboOn && !fxActive ? (
								<span className="cp-combo" ref={comboRef}>
									<span className="cp-combo-count" />
									<span className="cp-combo-word">{COMBO_WORD}</span>
								</span>
							) : null}
							{caption && !fxActive ? (
								<span className="cp-caption">
									<span className="cp-caption-title">{caption.title}</span>
									{caption.level ? (
										<span className="cp-caption-level">{caption.level}</span>
									) : null}
								</span>
							) : null}
							<span className="cp-mark">{WATERMARK}</span>
						</div>
					) : null}
					{phase === "idle" ? (
						<div className="cp-cover">
							{poster ? (
								// biome-ignore lint/performance/noImgElement: R2 object, loaded straight from the public domain
								<img
									className="cp-poster"
									src={poster}
									crossOrigin="anonymous"
									alt=""
									width={1280}
									height={720}
									loading="lazy"
									decoding="async"
									fetchPriority="low"
								/>
							) : null}
							<button
								type="button"
								className="btn btn-primary cp-start"
								aria-label={fill(t.startLabel, { level: rank })}
								onClick={() => {
									if (level && version) void open(level, version.tree);
								}}
							>
								<Play size={18} weight="fill" aria-hidden />
								{t.start}
							</button>
							{linkedNote ? <p className="cp-linked">{linkedNote}</p> : null}
						</div>
					) : null}
					{phase === "failed" || phase === "nogl" ? (
						<div className="cp-status" data-error="true">
							<p>{phase === "nogl" ? t.noGl : t.failed}</p>
							{phase === "failed" ? (
								<button
									type="button"
									className="btn btn-primary"
									onClick={() => {
										if (level && version) void open(level, version.tree);
									}}
								>
									{t.retry}
								</button>
							) : null}
						</div>
					) : loadingText ? (
						<div className="cp-status">
							<p>{loadingText}</p>
						</div>
					) : null}
				</div>
				<p className="sr-only" aria-live="polite">
					{phase === "failed"
						? t.failed
						: loadingText ||
							(firstFailed ? t.firstPlayFailed : "") ||
							(linkDone ? t.linkCopied : "")}
				</p>
				<div className="cp-bar">
					<button
						type="button"
						className="btn btn-ghost btn-icon"
						disabled={!ready}
						aria-label={playing ? t.pause : t.play}
						title={playing ? t.pause : t.play}
						onClick={() => player.current?.toggle()}
					>
						{playing ? (
							<Pause size={18} weight="fill" aria-hidden />
						) : (
							<Play size={18} weight="fill" aria-hidden />
						)}
					</button>
					<button
						type="button"
						className="btn btn-ghost btn-icon"
						disabled={!ready}
						aria-label={t.back}
						title={t.back}
						onClick={() => player.current?.skip(-SKIP)}
					>
						<Rewind size={18} aria-hidden />
					</button>
					<button
						type="button"
						className="btn btn-ghost btn-icon"
						disabled={!ready}
						aria-label={t.forward}
						title={t.forward}
						onClick={() => player.current?.skip(SKIP)}
					>
						<FastForward size={18} aria-hidden />
					</button>
					<div className="cp-seekwrap">
						{strip ? (
							<svg
								className="cp-density"
								viewBox="0 0 100 10"
								preserveAspectRatio="none"
								aria-hidden="true"
								focusable="false"
							>
								{strip.noise ? (
									<path className="cp-density-noise" d={strip.noise} />
								) : null}
								{loop ? (
									<path
										className="cp-density-loop"
										data-on={looping}
										d={loopBand(loop, duration)}
									/>
								) : null}
								<path d={strip.bars} />
							</svg>
						) : null}
						<input
							ref={seekBar}
							className="cp-seek"
							type="range"
							min={0}
							max={duration || 1}
							step={0.05}
							defaultValue={0}
							disabled={!ready}
							aria-label={t.seek}
							onPointerDown={() => {
								dragging.current = true;
							}}
							onPointerUp={() => {
								dragging.current = false;
							}}
							onPointerCancel={() => {
								dragging.current = false;
							}}
							onInput={(event) =>
								player.current?.seek(Number(event.currentTarget.value))
							}
						/>
					</div>
					<span ref={time} className="cp-clock">
						0:00 / 0:00
					</span>
					{hardest ? (
						<button
							type="button"
							className="btn btn-ghost cp-dense"
							disabled={!ready}
							title={fill(hardest.noise ? t.hardestNoise : t.hardestHint, {
								n: hardest.count,
							})}
							aria-label={fill(hardest.noise ? t.hardestNoise : t.hardestHint, {
								n: hardest.count,
							})}
							onClick={() =>
								player.current?.seek(Math.max(0, hardest.start - LEAD_IN))
							}
						>
							{t.hardest}
						</button>
					) : null}
					<div className="cp-loop">
						<button
							type="button"
							className="btn btn-ghost cp-dense"
							disabled={!ready}
							aria-pressed={looping}
							title={t.loopHint}
							onClick={toggleLoop}
						>
							{t.loop}
						</button>
						<button
							type="button"
							className="btn btn-ghost cp-dense"
							disabled={!ready}
							aria-label={t.loopStart}
							title={t.loopStart}
							onClick={() => markLoop("start")}
						>
							A
						</button>
						<button
							type="button"
							className="btn btn-ghost cp-dense"
							disabled={!ready}
							aria-label={t.loopEnd}
							title={t.loopEnd}
							onClick={() => markLoop("end")}
						>
							B
						</button>
					</div>
					<button
						type="button"
						className="btn btn-ghost cp-dense"
						title={t.copyLinkHint}
						onClick={() => void copyLink()}
					>
						{linkDone ? t.linkCopied : t.copyLink}
					</button>
					<select
						className="cp-speed"
						value={speed}
						aria-label={t.speed}
						title={t.speed}
						onChange={(event) => setSpeed(Number(event.currentTarget.value))}
					>
						{SPEEDS.map((v) => (
							<option key={v} value={v}>
								{`${v}×`}
							</option>
						))}
					</select>
					<div className="cp-tools">
						{firstMatches.length ? (
							<button
								type="button"
								className="btn btn-ghost cp-dense"
								aria-pressed={firstOn}
								aria-describedby={`${ids}-fp`}
								onClick={toggleFirst}
							>
								{t.firstPlay}
							</button>
						) : null}
						{firstOn && firstMatches.length > 1 ? (
							<select
								className="cp-speed cp-firstplay-pick"
								value={firstSource?.play.id}
								aria-label={t.firstPlayPick}
								title={t.firstPlayPick}
								onChange={(event) => pickFirst(event.currentTarget.value)}
							>
								{firstMatches.map((s) => (
									<option key={s.play.id} value={s.play.id}>
										{playLabel(t.firstPlays, s.play.id)}
									</option>
								))}
							</select>
						) : null}
						<button
							type="button"
							className="btn btn-ghost btn-icon"
							aria-pressed={loud}
							aria-label={t.hitSounds}
							title={t.hitSounds}
							onClick={() => {
								if (volume === 0) {
									setVolume(1);
									setMuted(false);
									writeLocal(VOLUME_KEY, "1");
								} else {
									setMuted(!muted);
								}
							}}
						>
							{loud ? (
								<SpeakerHigh size={18} aria-hidden />
							) : (
								<SpeakerSlash size={18} aria-hidden />
							)}
						</button>
						<button
							type="button"
							className="btn btn-ghost"
							title={t.settingsTitle}
							onClick={() => dialog.current?.showModal()}
						>
							<SlidersHorizontal size={18} aria-hidden />
							{t.settings}
						</button>
						{canVideo ? (
							<button
								type="button"
								className="btn btn-ghost"
								disabled={
									!ready ||
									video.state === "rendering" ||
									audio?.kind === "loading" ||
									(firstOn && firstState === "loading")
								}
								title={t.videoHint}
								onClick={() => void makeVideo()}
							>
								<FilmStrip size={18} aria-hidden />
								{t.video}
							</button>
						) : null}
						{fullscreen.canFull ? (
							<button
								type="button"
								className="btn btn-ghost btn-icon"
								aria-label={fullscreen.full ? t.exitFullscreen : t.fullscreen}
								title={fullscreen.full ? t.exitFullscreen : t.fullscreen}
								onClick={fullscreen.toggleFull}
							>
								{fullscreen.full ? (
									<CornersIn size={18} aria-hidden />
								) : (
									<CornersOut size={18} aria-hidden />
								)}
							</button>
						) : null}
					</div>
				</div>
				{firstMatches.length ? (
					<div className="cp-firstplay">
						<p id={`${ids}-fp`} className="field-hint cp-firstplay-hint">
							{t.firstPlayHint}
						</p>
						{firstOn && firstState === "loading" && playing ? (
							<p className="field-hint">{t.firstPlayLoading}</p>
						) : null}
						{firstFailed ? (
							<p className="cp-firstplay-failed">
								{t.firstPlayFailed}
								<button
									type="button"
									className="btn btn-ghost btn-sm"
									disabled={!ready}
									onClick={retryFirst}
								>
									{t.retry}
								</button>
							</p>
						) : null}
					</div>
				) : null}
				{video.state === "rendering" ? (
					<div className="cp-video" role="status">
						<progress max={1} value={video.progress} aria-label={t.video} />
						<span>
							{fill(t.videoProgress, { p: Math.round(video.progress * 100) })}
						</span>
						<button
							type="button"
							className="btn btn-ghost btn-sm"
							onClick={() => videoAbort.current?.abort()}
						>
							{t.videoCancel}
						</button>
					</div>
				) : video.state === "failed" ? (
					<p className="callout" role="status">
						{t.videoFailed}
					</p>
				) : video.state === "done" ? (
					<p className="field-hint" role="status">
						{t.videoDone}
					</p>
				) : null}
				<p id={`${ids}-keys`} className="field-hint cp-keys">
					{t.keys}
				</p>
				{audio?.kind === "failed" ? (
					<p className="callout">{t.noAudio}</p>
				) : null}
				{/* biome-ignore lint/a11y/useKeyWithClickEvents: a click on the backdrop closes it; the keyboard already has Escape */}
				<dialog
					ref={dialog}
					className="cp-dialog"
					aria-labelledby={`${ids}-set`}
					onClick={(event) => {
						if (event.target === dialog.current) dialog.current.close();
					}}
				>
					<div className="cp-dialog-head">
						<h3 id={`${ids}-set`}>{t.settingsTitle}</h3>
						<button
							type="button"
							className="btn btn-quiet btn-icon btn-sm"
							aria-label={t.close}
							title={t.close}
							onClick={() => dialog.current?.close()}
						>
							<X size={16} aria-hidden />
						</button>
					</div>
					<div className="cp-dialog-body">
						<h4>{t.soundSection}</h4>
						<label className="cp-set">
							<span>{t.hitVolume}</span>
							<input
								type="range"
								min={0}
								max={VOLUME_MAX * 100}
								step={5}
								value={Math.round((muted ? 0 : volume) * 100)}
								aria-valuetext={pct(muted ? 0 : volume)}
								onChange={(event) => {
									const next = Number(event.currentTarget.value) / 100;
									setVolume(next);
									setMuted(false);
									writeLocal(VOLUME_KEY, String(next));
								}}
							/>
							<output>{pct(muted ? 0 : volume)}</output>
						</label>
						{HIT_KINDS.map((kind, k) => (
							<label key={kind} className="cp-set cp-set-kind">
								<span>{t.hitKinds[kind]}</span>
								<input
									type="range"
									min={0}
									max={100}
									step={5}
									value={Math.round((mix[k] ?? 1) * 100)}
									aria-valuetext={pct(mix[k] ?? 1)}
									onChange={(event) =>
										setKind(k, Number(event.currentTarget.value) / 100)
									}
									onPointerUp={() => player.current?.previewHit(k)}
									onKeyUp={(event) => {
										if (/^(Arrow|Home|End|Page)/.test(event.key))
											player.current?.previewHit(k);
									}}
								/>
								<output>{pct(mix[k] ?? 1)}</output>
								<button
									type="button"
									className="btn btn-ghost btn-icon btn-sm"
									disabled={!player.current}
									aria-label={fill(t.hitTest, { kind: t.hitKinds[kind] })}
									title={fill(t.hitTest, { kind: t.hitKinds[kind] })}
									onClick={() => player.current?.previewHit(k)}
								>
									<Play size={14} weight="fill" aria-hidden />
								</button>
							</label>
						))}
						<h4>{t.lookSection}</h4>
						<label className="cp-set">
							<span>{t.noteSize}</span>
							<input
								type="range"
								min={SIZE_MIN * 100}
								max={SIZE_MAX * 100}
								step={5}
								value={Math.round(noteSize * 100)}
								aria-valuetext={pct(noteSize)}
								onChange={(event) => {
									const next = Number(event.currentTarget.value) / 100;
									setNoteSize(next);
									writeLocal(SIZE_KEY, String(next));
								}}
							/>
							<output>{pct(noteSize)}</output>
						</label>
						<label className="cp-check">
							<input
								type="checkbox"
								checked={chords}
								onChange={(event) => {
									const next = event.currentTarget.checked;
									setChords(next);
									writeLocal(CHORD_KEY, next ? "1" : "0");
								}}
							/>
							<span>
								{t.chordColors}
								<small>{t.chordColorsHint}</small>
							</span>
						</label>
						<label className="cp-check">
							<input
								type="checkbox"
								checked={comboOn}
								onChange={(event) => {
									const next = event.currentTarget.checked;
									setComboOn(next);
									writeLocal(COMBO_KEY, next ? "1" : "0");
								}}
							/>
							<span>
								{t.combo}
								<small>{t.comboHint}</small>
							</span>
						</label>
						{hasNoise ? (
							<label className="cp-check">
								<input
									type="checkbox"
									checked={noise}
									onChange={(event) => {
										const next = event.currentTarget.checked;
										setNoise(next);
										writeLocal(NOISE_KEY, next ? "1" : "0");
									}}
								/>
								<span>
									{t.noise}
									<small>{t.noiseHint}</small>
								</span>
							</label>
						) : null}
					</div>
					<div className="cp-dialog-foot">
						<button type="button" className="btn btn-ghost" onClick={reset}>
							{t.reset}
						</button>
						<button
							type="button"
							className="btn btn-primary"
							onClick={() => dialog.current?.close()}
						>
							{t.close}
						</button>
					</div>
				</dialog>
			</div>
		</section>
	);
}
