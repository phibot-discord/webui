"use client";

import {
	type ButtonHTMLAttributes,
	type ReactNode,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";

export function useToolDismiss(
	open: boolean,
	onClose: (reason: "outside" | "escape" | "blur") => void,
	root: RefObject<HTMLElement | null>,
) {
	useEffect(() => {
		if (!open) return;
		const node = root.current;
		const onPointer = (e: PointerEvent) => {
			if (!root.current?.contains(e.target as Node)) onClose("outside");
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape" && !e.defaultPrevented) onClose("escape");
		};
		const onFocusOut = (e: FocusEvent) => {
			const next = e.relatedTarget as Node | null;
			if (next && !root.current?.contains(next)) onClose("blur");
		};
		document.addEventListener("pointerdown", onPointer);
		document.addEventListener("keydown", onKey);
		node?.addEventListener("focusout", onFocusOut);
		return () => {
			document.removeEventListener("pointerdown", onPointer);
			document.removeEventListener("keydown", onKey);
			node?.removeEventListener("focusout", onFocusOut);
		};
	}, [open, onClose, root]);
}

export function SteadyButton({
	labels,
	children,
	className,
	...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { labels: ReactNode[] }) {
	return (
		<button
			className={`btn btn-steady${className ? ` ${className}` : ""}`}
			{...props}
		>
			<span className="btn-steady-sizer" aria-hidden="true">
				{labels.map((label, i) => (
					<span key={typeof label === "string" ? label : i}>{label}</span>
				))}
			</span>
			<span className="btn-steady-live">{children}</span>
		</button>
	);
}

export function ToolPop({
	labelledBy,
	children,
}: {
	labelledBy?: string;
	children: ReactNode;
}) {
	const ref = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		const pop = ref.current;
		if (!pop) return;
		const before = document.activeElement;
		const trigger =
			before instanceof HTMLElement &&
			before !== document.body &&
			!pop.contains(before)
				? before
				: (pop.parentElement?.querySelector<HTMLElement>("[aria-expanded]") ??
					null);
		pop.focus({ preventScroll: true });
		const restore = () => {
			if (trigger?.isConnected) trigger.focus({ preventScroll: true });
		};
		return () => {
			const active = document.activeElement;
			if (active && pop.contains(active)) {
				restore();
				return;
			}
			if (active && active !== document.body) return;
			requestAnimationFrame(() => {
				const now = document.activeElement;
				if (!now || now === document.body) restore();
			});
		};
	}, []);

	return (
		<div
			ref={ref}
			className="tool-pop"
			role="dialog"
			aria-modal="false"
			aria-labelledby={labelledBy}
			tabIndex={-1}
		>
			{children}
		</div>
	);
}

export function Announce({ children }: { children?: ReactNode }) {
	return (
		<p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
			{children}
		</p>
	);
}

export function useSettled(text: string, ms = 700) {
	const [settled, setSettled] = useState("");
	useEffect(() => {
		const id = window.setTimeout(() => setSettled(text), ms);
		return () => window.clearTimeout(id);
	}, [text, ms]);
	return settled;
}

const noSubscribe = () => () => {};

export function useHydrated(): boolean {
	return useSyncExternalStore(
		noSubscribe,
		() => true,
		() => false,
	);
}
