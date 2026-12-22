"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { InlineConfirm } from "@/components/InlineConfirm";
import { Announce } from "@/components/Tool";
import { useI18n } from "@/i18n/provider";
import { persistCardReload } from "@/lib/save-refresh";

const UNBIND_REFRESH_MS = 3_000;
const UNBIND_WAIT_MS = 75_000;

export function UnbindButton({
	manual = false,
	scope = "phigros",
	inline = false,
	small = false,
}: {
	manual?: boolean;
	scope?: "phigros" | "phira";
	inline?: boolean;
	small?: boolean;
}) {
	const { m } = useI18n();
	const phira = scope === "phira";
	const copy = phira
		? {
				button: m.phiraAccount.unbind,
				question: m.phiraAccount.unbindQuestion,
				hold: m.phiraAccount.unbindHold,
				yes: m.phiraAccount.unbindYes,
				done: m.phiraAccount.unbindDone,
				failed: m.phiraAccount.unbindFailed,
			}
		: manual
			? {
					button: m.manual.clear,
					question: m.manual.clearQuestion,
					hold: m.manual.clearHold,
					yes: m.manual.clearYes,
					done: m.manual.clearDone,
					failed: m.manual.clearFailed,
				}
			: {
					button: m.bind.unbind,
					question: m.bind.unbindQuestion,
					hold: m.bind.unbindHold,
					yes: m.bind.unbindYes,
					done: m.bind.unbindDone,
					failed: m.bind.unbindFailed,
				};
	const warning = phira ? m.phiraAccount.unbindWarning : undefined;
	const router = useRouter();
	const [asking, setAsking] = useState(false);
	const [waiting, setWaiting] = useState(false);
	const [refreshing, startRefresh] = useTransition();
	const [error, setError] = useState<string>();
	const failed = copy.failed;

	useEffect(() => {
		if (!waiting || refreshing) return;
		const again = window.setTimeout(
			() => startRefresh(() => router.refresh()),
			UNBIND_REFRESH_MS,
		);
		return () => window.clearTimeout(again);
	}, [waiting, refreshing, router]);

	useEffect(() => {
		if (!waiting) return;
		const stop = window.setTimeout(() => {
			setWaiting(false);
			setError(failed);
		}, UNBIND_WAIT_MS);
		return () => window.clearTimeout(stop);
	}, [waiting, failed]);

	async function unbind() {
		if (waiting) return;
		setError(undefined);
		let res: Response;
		try {
			res = await fetch(phira ? "/api/phira/unbind" : "/api/unbind", {
				method: "POST",
			});
		} catch {
			setError(failed);
			throw new Error(failed);
		}
		const data = (await res.json().catch(() => ({}))) as { error?: string };
		if (!res.ok) {
			const msg = data.error || failed;
			setError(msg);
			throw new Error(msg);
		}
		persistCardReload();
		setWaiting(true);
		startRefresh(() => router.refresh());
	}

	const control = (
		<InlineConfirm
			label={copy.button}
			question={copy.question}
			confirmLabel={copy.yes}
			cancelLabel={m.bind.unbindNo}
			holdHint={copy.hold}
			doneLabel={copy.done}
			undoWindow={0}
			tone="destructive"
			size={small ? "sm" : "md"}
			fullWidth={inline}
			isDisabled={waiting}
			className={inline ? "menu-ic-danger" : undefined}
			onConfirm={unbind}
			onStageChange={(next, prev) => {
				setAsking(next === "asking" || next === "working");
				if (next === "rest" || (prev === "rest" && next === "asking")) {
					setError(undefined);
				}
			}}
		/>
	);

	const announced = warning ? (
		<Announce>{asking ? warning : null}</Announce>
	) : null;

	if (inline) {
		return (
			<div className="menu-item">
				{control}
				{warning ? <p className="menu-hint">{warning}</p> : null}
				{announced}
				{error ? (
					<p className="field-error unbind-wrap-error" role="alert">
						{error}
					</p>
				) : null}
			</div>
		);
	}

	return (
		<div className="unbind-wrap">
			{control}
			{warning && asking ? (
				<p className="menu-hint unbind-wrap-warning">{warning}</p>
			) : null}
			{announced}
			{error ? (
				<p className="field-error unbind-wrap-error" role="alert">
					{error}
				</p>
			) : null}
		</div>
	);
}
