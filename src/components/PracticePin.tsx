"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useI18n } from "@/i18n/provider";
import { PRACTICE_MAX, type PracticeGoal } from "@/lib/practice-list";
import { fill } from "@/phi/lib/card-i18n";

export function PracticePin({
	id,
	rank,
	song,
	goal,
	value,
	from,
	kept,
	refresh = true,
	onAdded,
	onNote,
}: {
	id: string;
	rank: string;
	song: string;
	goal: PracticeGoal;
	value?: number;
	from?: number;
	kept: boolean;
	refresh?: boolean;
	onAdded?: () => void;
	onNote?: (note: "full" | "failed" | null) => void;
}) {
	const { m } = useI18n();
	const t = m.practice;
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	const [localKept, setLocalKept] = useState(false);
	const [localNote, setLocalNote] = useState<"full" | "failed" | null>(null);
	const onList = kept || localKept;

	async function add() {
		if (busy || onList) return;
		setBusy(true);
		setLocalNote(null);
		onNote?.(null);
		try {
			const res = await fetch("/api/practice-list", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					op: "add",
					id,
					rank,
					goal,
					value: goal === "acc" ? value : undefined,
					from,
				}),
			});
			if (res.status === 409) {
				if (onNote) onNote("full");
				else setLocalNote("full");
				return;
			}
			if (!res.ok) throw new Error(String(res.status));
			setLocalKept(true);
			onAdded?.();
			if (refresh) router.refresh();
		} catch {
			if (onNote) onNote("failed");
			else setLocalNote("failed");
		} finally {
			setBusy(false);
		}
	}

	return (
		<>
			<button
				type="button"
				className="btn btn-ghost btn-sm"
				disabled={onList || busy}
				aria-label={fill(t.addLabel, { song, level: rank })}
				onClick={() => void add()}
			>
				{onList ? t.added : t.add}
			</button>
			{localNote ? (
				<span className="field-hint" role="status">
					{" "}
					{localNote === "full"
						? fill(t.full, { max: PRACTICE_MAX })
						: t.failed}
				</span>
			) : null}
		</>
	);
}
