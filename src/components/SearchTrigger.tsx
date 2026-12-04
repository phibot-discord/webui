"use client";

import { useEffect, useState } from "react";
import { MagnifyingGlass } from "@/components/icons";
import { useI18n } from "@/i18n/provider";

export function SearchTrigger({
	onOpen,
	className,
}: {
	onOpen: () => void;
	className?: string;
}) {
	const t = useI18n().m.search;
	const [mac, setMac] = useState(false);

	useEffect(() => {
		setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
	}, []);

	return (
		<span className={className ? `sp-slot ${className}` : "sp-slot"}>
			<button
				type="button"
				className="btn btn-quiet sp-trigger"
				onClick={onOpen}
				aria-haspopup="dialog"
				aria-keyshortcuts={mac ? "Meta+K" : "Control+K"}
			>
				<span className="sp-icon">
					<MagnifyingGlass size={18} weight="bold" aria-hidden />
				</span>
				<span className="sp-reveal">
					<span className="sp-reveal-in">
						<span className="sp-trigger-text">{t.open}</span>
						<span className="sp-kbd" aria-hidden="true">
							{mac ? "⌘ K" : "Ctrl K"}
						</span>
					</span>
				</span>
			</button>
		</span>
	);
}
