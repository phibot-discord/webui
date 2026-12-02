"use client";

import {
	type KeyboardEvent,
	type ReactNode,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";

export type GuideTab = { id: string; label: string; content: ReactNode };

const APPLE_TOUCH = /iPhone|iPad|iPod/i;

export function GuideTabs({
	label,
	tabs,
	appleTab,
}: {
	label: string;
	tabs: GuideTab[];
	appleTab?: string;
}) {
	const base = useId();
	const [active, setActive] = useState(tabs[0]?.id);
	const panels = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!appleTab) return;
		const apple =
			APPLE_TOUCH.test(navigator.userAgent) ||
			(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
		if (apple) setActive(appleTab);
	}, [appleTab]);

	const pick = (id: string) => {
		for (const video of panels.current?.querySelectorAll("video") ?? [])
			video.pause();
		setActive(id);
	};

	const move = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
		const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
		if (!step) return;
		e.preventDefault();
		const next = tabs[(index + step + tabs.length) % tabs.length];
		if (!next) return;
		pick(next.id);
		document.getElementById(`${base}-tab-${next.id}`)?.focus();
	};

	return (
		<div className="guide-tabs">
			<div className="guide-tablist" role="tablist" aria-label={label}>
				{tabs.map((tab, index) => (
					<button
						key={tab.id}
						id={`${base}-tab-${tab.id}`}
						className="guide-tab"
						type="button"
						role="tab"
						aria-selected={active === tab.id}
						aria-controls={`${base}-panel-${tab.id}`}
						tabIndex={active === tab.id ? 0 : -1}
						onClick={() => pick(tab.id)}
						onKeyDown={(e) => move(e, index)}
					>
						{tab.label}
					</button>
				))}
			</div>
			<div ref={panels}>
				{tabs.map((tab) => (
					<div
						key={tab.id}
						id={`${base}-panel-${tab.id}`}
						className="guide-tabpanel"
						role="tabpanel"
						aria-labelledby={`${base}-tab-${tab.id}`}
						hidden={active !== tab.id}
					>
						{tab.content}
					</div>
				))}
			</div>
		</div>
	);
}
