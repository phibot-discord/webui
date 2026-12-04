"use client";

import {
	type ComponentPropsWithoutRef,
	type ReactNode,
	type PointerEvent as ReactPointerEvent,
	type Ref,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { Trash } from "@/components/icons";

export type InlineConfirmTone = "destructive" | "default";
export type InlineConfirmSize = "sm" | "md" | "lg";
export type InlineConfirmStage =
	| "rest"
	| "asking"
	| "working"
	| "done"
	| "undoing";
export type MisclickReason = "appeared" | "moved" | "fast";

export interface InlineConfirmProps
	extends Omit<ComponentPropsWithoutRef<"div">, "children"> {
	label?: ReactNode;
	icon?: ReactNode;
	question?: string;
	confirmLabel?: string;
	cancelLabel?: string;
	holdHint?: string;
	hold?: number;
	timeout?: number;
	onConfirm?: () => unknown;
	doneLabel?: string;
	onUndo?: () => unknown;
	undoLabel?: string;
	undoingLabel?: string;
	undoWindow?: number;
	onSettled?: () => void;
	onStageChange?: (
		stage: InlineConfirmStage,
		previous: InlineConfirmStage,
	) => void;
	tone?: InlineConfirmTone;
	guard?: boolean;
	size?: InlineConfirmSize;
	fullWidth?: boolean;
	isDisabled?: boolean;
	ref?: Ref<HTMLDivElement>;
}

const RING_RADIUS = 6.25;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const GUARD_SETTLE_MS = 400;
const GUARD_MAX_SPEED = 1500;
const GUARD_FLASH_MS = 600;
const HINT_DURATION_MS = 1800;
const DONE_SETTLE_MS = 1600;
const WIDTH_MORPH_MS = 220;
const HOLD_RETRACT_MS = 200;
const HOLD_LEAVE_MARGIN_PX = 8;

const GUARD_SAID: Record<MisclickReason, string> = {
	appeared:
		"Not pressed: it had only just appeared. Press again if you meant to.",
	moved:
		"Not pressed: it moved under the pointer as you clicked. Press again if you meant to.",
	fast: "Not pressed: the pointer was still moving fast. Press again if you meant to.",
};

function isThenable(value: unknown): value is PromiseLike<unknown> {
	return (
		value != null &&
		(typeof value === "object" || typeof value === "function") &&
		typeof (value as PromiseLike<unknown>).then === "function"
	);
}

export function clampFill(value: number): number {
	if (!Number.isFinite(value)) return 0;
	return Math.min(1, Math.max(0, value));
}

export function resolveAnchor(
	before: { left: number; right: number },
	after: { left: number; right: number },
	rtl: boolean,
): "start" | "end" | "center" | undefined {
	const left = Math.abs(after.left - before.left);
	const right = Math.abs(after.right - before.right);
	if (left + right <= 0.5) return undefined;
	const share = left / (left + right);
	const fixed = share < 0.25 ? "left" : share > 0.75 ? "right" : null;
	if (fixed == null) return "center";
	return (fixed === "left") !== rtl ? "start" : "end";
}

function useReducedMotion(): boolean {
	const [reduce, setReduce] = useState(false);

	useEffect(() => {
		if (typeof window === "undefined" || !window.matchMedia) return;
		const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
		const sync = () => setReduce(mq.matches);
		sync();
		mq.addEventListener("change", sync);
		return () => mq.removeEventListener("change", sync);
	}, []);

	return reduce;
}

function useMisclickGuard(
	ref: RefObject<HTMLButtonElement | null>,
	options: {
		disabled?: boolean;
		onGuard?: (reason: MisclickReason) => void;
	},
) {
	const opts = useRef(options);
	useLayoutEffect(() => {
		opts.current = options;
	});
	const disabled = options.disabled ?? false;

	useEffect(() => {
		const el = ref.current;
		if (disabled || !el) return;
		const never = Number.NEGATIVE_INFINITY;
		const place = () => {
			const r = el.getBoundingClientRect();
			return { x: r.left + window.scrollX, y: r.top + window.scrollY };
		};
		let shown = performance.now();
		let moved = never;
		let home = place();
		let lastMoveAt = never;
		let lastX = 0;
		let lastY = 0;
		let speed = 0;
		let inside = false;
		let blocked = false;
		let flagTimer = 0;

		const checkMoved = () => {
			const at = place();
			if (Math.abs(at.x - home.x) <= 6 && Math.abs(at.y - home.y) <= 6) {
				return false;
			}
			moved = performance.now();
			home = at;
			return true;
		};

		const onPointerMove = (e: PointerEvent) => {
			if (e.pointerType !== "mouse") return;
			const now = performance.now();
			if (lastMoveAt !== never) {
				const dt = (now - lastMoveAt) / 1000;
				if (dt > 0 && dt < 0.2) {
					speed = Math.hypot(e.clientX - lastX, e.clientY - lastY) / dt;
				} else {
					speed = 0;
				}
			}
			lastMoveAt = now;
			lastX = e.clientX;
			lastY = e.clientY;
		};

		const onOver = (e: PointerEvent) => {
			if (e.pointerType !== "mouse") return;
			if (!inside && performance.now() - lastMoveAt > 60) {
				moved = performance.now();
			}
			inside = true;
		};

		const onOut = (e: PointerEvent) => {
			if (!(e.relatedTarget instanceof Node) || !el.contains(e.relatedTarget)) {
				inside = false;
			}
		};

		const stop = (e: Event) => {
			e.preventDefault();
			e.stopImmediatePropagation();
		};

		const onPress = (e: PointerEvent) => {
			if (e.button !== 0 || e.pointerType !== "mouse") return;
			checkMoved();
			const now = performance.now();
			let reason: MisclickReason | null = null;
			if (now - shown < GUARD_SETTLE_MS) reason = "appeared";
			else if (now - moved < GUARD_SETTLE_MS) reason = "moved";
			else if (now - lastMoveAt < 40 && speed > GUARD_MAX_SPEED) {
				reason = "fast";
			}
			if (!reason) return;
			stop(e);
			blocked = true;
			shown = never;
			moved = never;
			el.setAttribute("data-misclick", reason);
			window.clearTimeout(flagTimer);
			flagTimer = window.setTimeout(
				() => el.removeAttribute("data-misclick"),
				GUARD_FLASH_MS,
			);
			opts.current.onGuard?.(reason);
		};

		const swallow = (e: Event) => {
			if (!blocked) return;
			stop(e);
			if (e.type === "click") blocked = false;
		};

		const release = () => {
			window.setTimeout(() => {
				blocked = false;
			}, 0);
		};

		const quiet = ["mousedown", "pointerup", "mouseup", "click"] as const;
		window.addEventListener("pointermove", onPointerMove, { passive: true });
		el.addEventListener("pointerover", onOver, true);
		el.addEventListener("pointerout", onOut, true);
		el.addEventListener("pointerdown", onPress, true);
		for (const type of quiet) el.addEventListener(type, swallow, true);
		window.addEventListener("pointerup", release);
		window.addEventListener("pointercancel", release);
		return () => {
			window.clearTimeout(flagTimer);
			el.removeAttribute("data-misclick");
			window.removeEventListener("pointermove", onPointerMove);
			el.removeEventListener("pointerover", onOver, true);
			el.removeEventListener("pointerout", onOut, true);
			el.removeEventListener("pointerdown", onPress, true);
			for (const type of quiet) el.removeEventListener(type, swallow, true);
			window.removeEventListener("pointerup", release);
			window.removeEventListener("pointercancel", release);
		};
	}, [ref, disabled]);
}

function Spinner({ size = 14 }: { size?: number }) {
	return (
		<svg
			className="ic-spinner"
			width={size}
			height={size}
			viewBox="0 0 16 16"
			fill="none"
			aria-hidden="true"
		>
			<circle
				cx="8"
				cy="8"
				r="6"
				stroke="currentColor"
				strokeOpacity={0.25}
				strokeWidth={2}
			/>
			<path
				d="M14 8a6 6 0 0 0-6-6"
				stroke="currentColor"
				strokeWidth={2}
				strokeLinecap="round"
			/>
		</svg>
	);
}

function DoneMark({ reduce }: { reduce: boolean }) {
	return (
		<span className="ic-done-mark" aria-hidden="true">
			<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
				<path
					className={reduce ? undefined : "ic-done-check"}
					d="M4.4 8.35 6.9 10.8 11.6 5.7"
					stroke="currentColor"
					strokeWidth={2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</svg>
		</span>
	);
}

function Stage({
	name,
	fullWidth,
	onSize,
	className,
	children,
}: {
	name: string;
	fullWidth: boolean;
	onSize: (el: HTMLElement) => void;
	className: string;
	children: ReactNode;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const report = useRef(onSize);

	useLayoutEffect(() => {
		report.current = onSize;
	});

	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		report.current(el);
		if (fullWidth || typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(() => report.current(el));
		observer.observe(el);
		return () => observer.disconnect();
	}, [fullWidth]);

	return (
		<div ref={ref} data-stage={name} className={`ic-stage ${className}`}>
			{children}
		</div>
	);
}

function Countdown({
	duration,
	paused,
	onEnd,
}: {
	duration: number;
	paused: boolean;
	onEnd: () => void;
}) {
	const ref = useRef<HTMLSpanElement>(null);
	const animRef = useRef<Animation | null>(null);
	const endRef = useRef(onEnd);
	const fallbackRemaining = useRef(duration);
	const fallbackStarted = useRef(0);
	const fallbackTimer = useRef(0);

	useLayoutEffect(() => {
		endRef.current = onEnd;
	});

	useEffect(() => {
		const el = ref.current;
		fallbackRemaining.current = duration;
		if (!el || typeof el.animate !== "function") {
			return () => {
				window.clearTimeout(fallbackTimer.current);
			};
		}
		const a = el.animate(
			[{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }],
			{
				duration,
				easing: "linear",
				fill: "forwards",
			},
		);
		a.onfinish = () => endRef.current();
		animRef.current = a;
		return () => {
			a.onfinish = null;
			a.cancel();
			animRef.current = null;
		};
	}, [duration]);

	useEffect(() => {
		const a = animRef.current;
		if (a) {
			if (paused) a.pause();
			else if (a.playState === "paused") a.play();
			return;
		}
		window.clearTimeout(fallbackTimer.current);
		if (paused) {
			if (fallbackStarted.current > 0) {
				fallbackRemaining.current = Math.max(
					0,
					fallbackRemaining.current -
						(performance.now() - fallbackStarted.current),
				);
				fallbackStarted.current = 0;
			}
			return;
		}
		fallbackStarted.current = performance.now();
		fallbackTimer.current = window.setTimeout(() => {
			fallbackStarted.current = 0;
			endRef.current();
		}, fallbackRemaining.current);
		return () => window.clearTimeout(fallbackTimer.current);
	}, [paused]);

	return <span ref={ref} aria-hidden="true" className="ic-countdown" />;
}

interface AskProps {
	text: string;
	textKey: string;
	cancelLabel: string;
	confirmLabel: string;
	hold: number;
	timeout: number;
	working: boolean;
	paused: boolean;
	reduce: boolean;
	guard: boolean;
	attempt: number;
	onCancel: () => void;
	onCommit: () => void;
	onHeld: (held: boolean) => void;
	onShort: () => void;
	onGuard: (reason: MisclickReason) => void;
	onTimeout: () => void;
}

function Ask({
	text,
	textKey,
	cancelLabel,
	confirmLabel,
	hold,
	timeout,
	working,
	paused,
	reduce,
	guard,
	attempt,
	onCancel,
	onCommit,
	onHeld,
	onShort,
	onGuard,
	onTimeout,
}: AskProps) {
	const confirmRef = useRef<HTMLButtonElement>(null);
	const fillLayerRef = useRef<HTMLSpanElement>(null);
	const ringCircleRef = useRef<SVGCircleElement>(null);
	const fillRef = useRef(0);
	const rafRef = useRef(0);
	const holdingRef = useRef(false);
	const pointerIdRef = useRef<number | null>(null);
	const keyHeldRef = useRef(false);
	const suppressClickRef = useRef(false);
	const committedRef = useRef(false);
	const holds = hold > 0;

	useMisclickGuard(confirmRef, { disabled: !guard, onGuard });

	const paintFill = useCallback((value: number) => {
		const next = clampFill(value);
		fillRef.current = next;
		fillLayerRef.current?.style.setProperty("--ic-fill", String(next));
		ringCircleRef.current?.style.setProperty("--ic-fill", String(next));
	}, []);

	const stopRaf = useCallback(() => {
		if (rafRef.current) {
			cancelAnimationFrame(rafRef.current);
			rafRef.current = 0;
		}
	}, []);

	const retractFill = useCallback(() => {
		stopRaf();
		const startVal = fillRef.current;
		if (startVal <= 0 || reduce) {
			paintFill(0);
			return;
		}
		const startedAt = performance.now();
		const tick = (now: number) => {
			const t = Math.min(1, (now - startedAt) / HOLD_RETRACT_MS);
			const eased = 1 - (1 - t) ** 3;
			paintFill(startVal * (1 - eased));
			if (t < 1) rafRef.current = requestAnimationFrame(tick);
			else rafRef.current = 0;
		};
		rafRef.current = requestAnimationFrame(tick);
	}, [paintFill, reduce, stopRaf]);

	useEffect(() => () => stopRaf(), [stopRaf]);

	useEffect(() => {
		if (attempt === 0) return;
		committedRef.current = false;
		holdingRef.current = false;
		pointerIdRef.current = null;
		keyHeldRef.current = false;
		retractFill();
	}, [attempt, retractFill]);

	const commit = useCallback(() => {
		if (committedRef.current) return;
		committedRef.current = true;
		holdingRef.current = false;
		pointerIdRef.current = null;
		keyHeldRef.current = false;
		onHeld(false);
		onCommit();
	}, [onCommit, onHeld]);

	const startHold = useCallback(() => {
		if (!holds || working || committedRef.current || holdingRef.current) return;
		holdingRef.current = true;
		onHeld(true);
		stopRaf();
		const startVal = fillRef.current;
		const remainingMs = Math.max(1, hold * (1 - startVal));
		const startedAt = performance.now();
		const tick = (now: number) => {
			if (!holdingRef.current || committedRef.current) return;
			const progress =
				startVal + ((now - startedAt) / remainingMs) * (1 - startVal);
			if (progress >= 1) {
				paintFill(1);
				rafRef.current = 0;
				commit();
				return;
			}
			paintFill(progress);
			rafRef.current = requestAnimationFrame(tick);
		};
		rafRef.current = requestAnimationFrame(tick);
	}, [commit, hold, holds, onHeld, paintFill, stopRaf, working]);

	const endHold = useCallback(
		(notifyShort: boolean) => {
			if (!holdingRef.current) return;
			holdingRef.current = false;
			pointerIdRef.current = null;
			keyHeldRef.current = false;
			window.setTimeout(() => {
				suppressClickRef.current = false;
			}, 0);
			onHeld(false);
			if (committedRef.current) return;
			retractFill();
			if (notifyShort) onShort();
		},
		[onHeld, onShort, retractFill],
	);

	useEffect(() => {
		if (!holds) return;
		const onWindowPointerMove = (e: PointerEvent) => {
			if (!holdingRef.current || pointerIdRef.current !== e.pointerId) return;
			const el = confirmRef.current;
			if (!el) return;
			const rect = el.getBoundingClientRect();
			const inside =
				e.clientX >= rect.left - HOLD_LEAVE_MARGIN_PX &&
				e.clientX <= rect.right + HOLD_LEAVE_MARGIN_PX &&
				e.clientY >= rect.top - HOLD_LEAVE_MARGIN_PX &&
				e.clientY <= rect.bottom + HOLD_LEAVE_MARGIN_PX;
			if (!inside) endHold(false);
		};
		const onWindowPointerEnd = (e: PointerEvent) => {
			if (!holdingRef.current || pointerIdRef.current !== e.pointerId) return;
			endHold(e.type === "pointerup");
		};
		window.addEventListener("pointermove", onWindowPointerMove, {
			passive: true,
		});
		window.addEventListener("pointerup", onWindowPointerEnd);
		window.addEventListener("pointercancel", onWindowPointerEnd);
		return () => {
			window.removeEventListener("pointermove", onWindowPointerMove);
			window.removeEventListener("pointerup", onWindowPointerEnd);
			window.removeEventListener("pointercancel", onWindowPointerEnd);
		};
	}, [endHold, holds]);

	const onConfirmPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
		if (working || committedRef.current) return;
		if (e.pointerType === "mouse" && e.button !== 0) return;
		if (!holds) return;
		pointerIdRef.current = e.pointerId;
		suppressClickRef.current = true;
		startHold();
	};

	const labelNode = (
		<span
			className={
				working && !(holds && reduce)
					? "ic-confirm-text is-hidden"
					: "ic-confirm-text"
			}
		>
			{confirmLabel}
		</span>
	);

	return (
		<>
			<span className="ic-question">
				<span key={textKey} className="ic-question-text">
					{text}
				</span>
				{timeout > 0 ? (
					<Countdown
						key={attempt}
						duration={timeout}
						paused={paused}
						onEnd={onTimeout}
					/>
				) : null}
			</span>
			<span className="ic-actions">
				<button
					type="button"
					data-autofocus=""
					disabled={working}
					className="ic-action ic-cancel"
					onClick={onCancel}
				>
					{cancelLabel}
				</button>
				<button
					ref={confirmRef}
					type="button"
					data-ic-guard={guard ? "" : undefined}
					aria-disabled={working || undefined}
					aria-busy={working || undefined}
					className={`ic-action ic-confirm${holds ? " ic-hold" : ""}${
						holds && reduce ? " ic-hold-ring" : ""
					}${working ? " is-working" : ""}`}
					onContextMenu={holds ? (e) => e.preventDefault() : undefined}
					onPointerDown={onConfirmPointerDown}
					onKeyDown={(e) => {
						if (!holds || working || committedRef.current) return;
						if (e.key !== " " && e.key !== "Enter") return;
						e.preventDefault();
						if (e.repeat) return;
						keyHeldRef.current = true;
						suppressClickRef.current = true;
						startHold();
					}}
					onKeyUp={(e) => {
						if (!keyHeldRef.current) return;
						if (e.key !== " " && e.key !== "Enter") return;
						e.preventDefault();
						endHold(true);
					}}
					onBlur={() => {
						if (keyHeldRef.current) endHold(false);
					}}
					onClick={(e) => {
						if (working || committedRef.current) return;
						if (suppressClickRef.current) {
							suppressClickRef.current = false;
							return;
						}
						if (!holds || e.detail === 0) {
							paintFill(holds ? 1 : 0);
							commit();
						}
					}}
				>
					{holds && reduce ? (
						<span className="ic-ring" aria-hidden="true">
							{working ? (
								<Spinner size={12} />
							) : (
								<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
									<circle
										cx="8"
										cy="8"
										r={RING_RADIUS}
										stroke="currentColor"
										strokeOpacity={0.3}
										strokeWidth={2}
									/>
									<circle
										ref={ringCircleRef}
										className="ic-ring-progress"
										cx="8"
										cy="8"
										r={RING_RADIUS}
										stroke="currentColor"
										strokeWidth={2}
										strokeLinecap="round"
										strokeDasharray={RING_CIRCUMFERENCE}
									/>
								</svg>
							)}
						</span>
					) : null}
					{labelNode}
					{holds && !reduce ? (
						<span ref={fillLayerRef} aria-hidden="true" className="ic-fill">
							{labelNode}
						</span>
					) : null}
					{working && !(holds && reduce) ? (
						<span className="ic-working-overlay" aria-hidden="true">
							<Spinner size={14} />
						</span>
					) : null}
				</button>
			</span>
		</>
	);
}

export function InlineConfirm({
	label = "Delete",
	icon,
	question = "Delete?",
	confirmLabel = "Delete",
	cancelLabel = "Cancel",
	holdHint,
	hold = 900,
	timeout = 6000,
	onConfirm,
	doneLabel = "Done",
	onUndo,
	undoLabel = "Undo",
	undoingLabel = "Restoring",
	undoWindow = 6000,
	onSettled,
	onStageChange,
	tone = "destructive",
	guard = true,
	size = "md",
	fullWidth = false,
	isDisabled = false,
	className,
	ref,
	...props
}: InlineConfirmProps) {
	const reduce = useReducedMotion();
	const [stage, setStage] = useState<InlineConfirmStage>("rest");
	const [hint, setHint] = useState(0);
	const [held, setHeld] = useState(false);
	const [hovered, setHovered] = useState(false);
	const [keyFocus, setKeyFocus] = useState(false);
	const [attempt, setAttempt] = useState(0);
	const [note, setNote] = useState("");
	const rootRef = useRef<HTMLDivElement | null>(null);
	const currentStageRef = useRef<InlineConfirmStage>("rest");
	const shownWidth = useRef(0);
	const resizeAnim = useRef<Animation | null>(null);
	const refocus = useRef(false);
	const previous = useRef<InlineConfirmStage>("rest");
	const runId = useRef(0);
	const spoken = useRef(0);
	const stageChangeRef = useRef(onStageChange);
	const settledRef = useRef(onSettled);

	useLayoutEffect(() => {
		stageChangeRef.current = onStageChange;
		settledRef.current = onSettled;
	});

	const holds = hold > 0;
	const hintText = holdHint ?? `Hold to ${confirmLabel.toLowerCase()}`;
	const iconSize = size === "sm" ? 15 : size === "lg" ? 18 : 16;
	const shownIcon =
		icon === undefined ? <Trash size={iconSize} aria-hidden /> : icon;

	const setRoot = useCallback(
		(node: HTMLDivElement | null) => {
			rootRef.current = node;
			if (typeof ref === "function") ref(node);
			else if (ref) ref.current = node;
		},
		[ref],
	);

	const say = useCallback((text: string) => {
		spoken.current++;
		setNote(spoken.current % 2 ? text : `${text}\u00a0`);
	}, []);

	const transition = useCallback((next: InlineConfirmStage) => {
		const prev = currentStageRef.current;
		currentStageRef.current = next;
		setStage(next);
		if (prev !== next) stageChangeRef.current?.(next, prev);
	}, []);

	const go = useCallback(
		(next: InlineConfirmStage) => {
			const el = rootRef.current;
			refocus.current = el?.contains(document.activeElement) ?? false;
			transition(next);
			setHint(0);
			setHeld(false);
		},
		[transition],
	);

	const fit = useCallback(
		(content: HTMLElement) => {
			const el = rootRef.current;
			if (!el) return;
			if (fullWidth) {
				el.style.width = "";
				shownWidth.current = 0;
				return;
			}
			const border = el.offsetWidth - el.clientWidth;
			const next = content.offsetWidth + border;
			const before = shownWidth.current;
			shownWidth.current = next;
			if (before === 0 || Math.abs(next - before) < 0.5) return;
			const from = resizeAnim.current ? el.offsetWidth : before;
			if (Math.abs(next - from) < 0.5) return;
			const prevAnim = resizeAnim.current;
			resizeAnim.current = null;
			prevAnim?.cancel();

			el.style.width = `${from}px`;
			const a = el.getBoundingClientRect();
			el.style.width = `${next}px`;
			const b = el.getBoundingClientRect();
			const rtl = getComputedStyle(el).direction === "rtl";
			const anchor = resolveAnchor(a, b, rtl);
			if (anchor) el.dataset.anchor = anchor;

			if (reduce || typeof el.animate !== "function") {
				el.style.width = "";
				return;
			}
			const anim = el.animate(
				[{ width: `${from}px` }, { width: `${next}px` }],
				{
					duration: WIDTH_MORPH_MS,
					easing: "cubic-bezier(0.22, 1, 0.36, 1)",
				},
			);
			resizeAnim.current = anim;
			const finishResize = () => {
				if (resizeAnim.current === anim) {
					resizeAnim.current = null;
					el.style.width = "";
				}
			};
			anim.onfinish = finishResize;
			anim.oncancel = finishResize;
		},
		[fullWidth, reduce],
	);

	useEffect(
		() => () => {
			runId.current = -1;
			resizeAnim.current?.cancel();
		},
		[],
	);

	useEffect(() => {
		if (hint === 0) return;
		const id = window.setTimeout(() => setHint(0), HINT_DURATION_MS);
		return () => window.clearTimeout(id);
	}, [hint]);

	useLayoutEffect(() => {
		const from = previous.current;
		previous.current = stage;
		if (from === stage) return;
		const el = rootRef.current;
		if (!el) return;
		const move =
			stage === "asking"
				? from === "rest" || refocus.current
				: stage !== "working" && refocus.current;
		if (!move) return;
		const key = stage === "working" ? "asking" : stage;
		const target = el.querySelector<HTMLElement>(
			`[data-stage="${key}"] [data-autofocus]`,
		);
		if (target && !target.hasAttribute("disabled")) {
			target.focus({ preventScroll: true });
		} else {
			el.focus({ preventScroll: true });
		}
	}, [stage]);

	const askAnnouncement = holds ? `${question} ${hintText}.` : question;

	const open = () => {
		if (isDisabled) return;
		go("asking");
		say(askAnnouncement);
	};

	const cancel = useCallback(() => {
		runId.current++;
		go("rest");
	}, [go]);

	const settle = useCallback(() => {
		runId.current++;
		go("rest");
		settledRef.current?.();
	}, [go]);

	const finish = useCallback(() => {
		go("done");
		say(
			onUndo && undoWindow > 0
				? `${doneLabel}. ${undoLabel} is available.`
				: `${doneLabel}.`,
		);
	}, [doneLabel, go, onUndo, say, undoLabel, undoWindow]);

	const fail = useCallback(() => {
		refocus.current = false;
		transition("asking");
		setAttempt((n) => n + 1);
		say(askAnnouncement);
	}, [askAnnouncement, say, transition]);

	const commit = useCallback(() => {
		const id = ++runId.current;
		let result: unknown;
		try {
			result = onConfirm?.();
		} catch (error) {
			fail();
			throw error;
		}
		if (!isThenable(result)) {
			finish();
			return;
		}
		transition("working");
		setHint(0);
		result.then(
			() => {
				if (runId.current === id) finish();
			},
			() => {
				if (runId.current === id) fail();
			},
		);
	}, [fail, finish, onConfirm, transition]);

	const undo = () => {
		const id = ++runId.current;
		let result: unknown;
		try {
			result = onUndo?.();
		} catch (error) {
			go("done");
			throw error;
		}
		if (!isThenable(result)) {
			go("rest");
			return;
		}
		go("undoing");
		say(`${undoingLabel}.`);
		result.then(
			() => {
				if (runId.current === id) go("rest");
			},
			() => {
				if (runId.current === id) finish();
			},
		);
	};

	useEffect(() => {
		if (stage !== "done" || undoWindow > 0 || isDisabled) return;
		settledRef.current?.();
		const id = window.setTimeout(() => {
			runId.current++;
			go("rest");
		}, DONE_SETTLE_MS);
		return () => window.clearTimeout(id);
	}, [go, isDisabled, stage, undoWindow]);

	useEffect(() => {
		const el = rootRef.current;
		if (!el) return;
		const onEnter = () => setHovered(true);
		const onLeave = () => setHovered(false);
		const onFocusIn = (event: FocusEvent) => {
			setKeyFocus(
				event.target instanceof Element &&
					event.target !== el &&
					event.target.matches(":focus-visible"),
			);
		};
		const onFocusOut = (event: FocusEvent) => {
			const next = event.relatedTarget;
			if (!(next instanceof Node) || !el.contains(next)) setKeyFocus(false);
		};
		el.addEventListener("pointerenter", onEnter);
		el.addEventListener("pointerleave", onLeave);
		el.addEventListener("focusin", onFocusIn);
		el.addEventListener("focusout", onFocusOut);
		return () => {
			el.removeEventListener("pointerenter", onEnter);
			el.removeEventListener("pointerleave", onLeave);
			el.removeEventListener("focusin", onFocusIn);
			el.removeEventListener("focusout", onFocusOut);
		};
	}, []);

	useEffect(() => {
		if (stage !== "asking") return;
		const el = rootRef.current;
		if (!el) return;
		const onEscape = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			event.stopPropagation();
			cancel();
		};
		el.addEventListener("keydown", onEscape);
		return () => el.removeEventListener("keydown", onEscape);
	}, [cancel, stage]);

	const paused = hovered || keyFocus || held || stage === "working";
	const offersUndo = onUndo != null && undoWindow > 0;
	const activeStageKey = stage === "working" ? "asking" : stage;

	return (
		<div
			{...props}
			ref={setRoot}
			tabIndex={-1}
			data-size={size}
			data-tone={tone}
			data-stage-state={stage}
			data-full-width={fullWidth ? "true" : undefined}
			data-disabled={isDisabled ? "true" : undefined}
			className={className ? `ic ${className}` : "ic"}
		>
			{activeStageKey === "rest" ? (
				<Stage
					key="rest"
					name="rest"
					fullWidth={fullWidth}
					onSize={fit}
					className="ic-stage-rest"
				>
					<button
						type="button"
						data-ic-rest=""
						data-autofocus=""
						disabled={isDisabled}
						onClick={open}
						className={`ic-trigger${shownIcon == null ? " is-plain" : ""}`}
					>
						{shownIcon}
						<span className="ic-trigger-label">{label}</span>
					</button>
				</Stage>
			) : null}

			{activeStageKey === "asking" ? (
				<Stage
					key="asking"
					name="asking"
					fullWidth={fullWidth}
					onSize={fit}
					className="ic-stage-ask"
				>
					<Ask
						text={hint > 0 ? hintText : question}
						textKey={hint > 0 ? "hint" : "question"}
						cancelLabel={cancelLabel}
						confirmLabel={confirmLabel}
						hold={hold}
						timeout={timeout}
						working={stage === "working"}
						paused={paused}
						reduce={reduce}
						guard={guard}
						attempt={attempt}
						onCancel={cancel}
						onCommit={commit}
						onHeld={setHeld}
						onShort={() => {
							setHint((n) => n + 1);
							say(hintText);
						}}
						onGuard={(reason) => say(GUARD_SAID[reason])}
						onTimeout={cancel}
					/>
				</Stage>
			) : null}

			{activeStageKey === "done" ? (
				<Stage
					key="done"
					name="done"
					fullWidth={fullWidth}
					onSize={fit}
					className={`ic-stage-done${offersUndo ? " has-undo" : ""}`}
				>
					<DoneMark reduce={reduce} />
					<span className="ic-question">
						<span className="ic-question-text">{doneLabel}</span>
						{undoWindow > 0 ? (
							<Countdown duration={undoWindow} paused={paused} onEnd={settle} />
						) : null}
					</span>
					{offersUndo ? (
						<button
							type="button"
							data-autofocus=""
							onClick={undo}
							className="ic-action ic-undo"
						>
							{undoLabel}
						</button>
					) : null}
				</Stage>
			) : null}

			{activeStageKey === "undoing" ? (
				<Stage
					key="undoing"
					name="undoing"
					fullWidth={fullWidth}
					onSize={fit}
					className="ic-stage-undoing"
				>
					<Spinner size={14} />
					<span className="ic-question-text">{undoingLabel}</span>
				</Stage>
			) : null}

			<span role="status" aria-live="polite" className="sr-only">
				{note}
			</span>
		</div>
	);
}
