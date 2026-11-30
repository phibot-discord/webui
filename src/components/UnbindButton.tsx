"use client";

import { useRouter } from "next/navigation";
import {
	useCallback,
	useEffect,
	useId,
	useRef,
	useState,
	useTransition,
} from "react";
import { SteadyButton, ToolPop, useToolDismiss } from "@/components/Tool";
import { useI18n } from "@/i18n/provider";
import { persistCardReload } from "@/lib/save-refresh";

const UNBIND_REFRESH_MS = 3_000;
const UNBIND_WAIT_MS = 75_000;

export function UnbindButton({
	manual = false,
	inline = false,
	small = false,
}: {
	manual?: boolean;
	inline?: boolean;
	small?: boolean;
}) {
	const { m } = useI18n();
	const copy = manual
		? {
				button: m.manual.clear,
				confirm: m.manual.clearConfirm,
				yes: m.manual.clear,
				pending: m.manual.clearing,
				failed: m.manual.clearFailed,
			}
		: {
				button: m.bind.unbind,
				confirm: m.bind.unbindConfirm,
				yes: m.bind.unbindYes,
				pending: m.bind.unbinding,
				failed: m.bind.unbindFailed,
			};
	const router = useRouter();
	const root = useRef<HTMLDivElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);
	const confirmBox = useRef<HTMLFieldSetElement>(null);
	const titleId = useId();
	const boxId = useId();
	const [confirming, setConfirming] = useState(false);
	const [pending, setPending] = useState(false);
	const [waiting, setWaiting] = useState(false);
	const [refreshing, startRefresh] = useTransition();
	const [error, setError] = useState<string>();
	const busy = pending || waiting;
	const failed = copy.failed;
	const close = useCallback(() => {
		if (!busy) setConfirming(false);
	}, [busy]);
	useToolDismiss(confirming && !inline, close, root);

	useEffect(() => {
		if (inline && confirming) confirmBox.current?.focus();
	}, [inline, confirming]);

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
		if (busy) return;
		setPending(true);
		setError(undefined);
		try {
			const res = await fetch("/api/unbind", { method: "POST" });
			const data = (await res.json().catch(() => ({}))) as { error?: string };
			if (!res.ok) {
				setError(data.error || failed);
				return;
			}
			persistCardReload();
			setWaiting(true);
			startRefresh(() => router.refresh());
		} catch {
			setError(failed);
		} finally {
			setPending(false);
		}
	}

	const question = (
		<p className="tool-pop-copy" id={titleId}>
			{copy.confirm}
		</p>
	);
	const body = (
		<>
			{error ? (
				<p className="field-error tool-pop-error" role="alert">
					{error}
				</p>
			) : null}
			<div className="tool-pop-actions">
				<SteadyButton
					className="btn-danger"
					type="button"
					aria-disabled={busy || undefined}
					aria-busy={busy || undefined}
					labels={[copy.yes, copy.pending]}
					onClick={() => void unbind()}
				>
					{busy ? copy.pending : copy.yes}
				</SteadyButton>
				<button
					className="btn btn-ghost"
					type="button"
					disabled={busy}
					onClick={() => {
						setConfirming(false);
						trigger.current?.focus();
					}}
				>
					{m.bind.unbindNo}
				</button>
			</div>
		</>
	);

	if (inline) {
		return (
			<div className="menu-item">
				<button
					ref={trigger}
					className="btn btn-ghost menu-btn menu-btn-danger"
					type="button"
					aria-expanded={confirming}
					aria-controls={confirming ? boxId : undefined}
					disabled={busy}
					onClick={() => {
						setError(undefined);
						setConfirming((open) => !open);
					}}
				>
					{copy.button}
				</button>
				{confirming ? (
					<fieldset
						ref={confirmBox}
						className="menu-confirm"
						id={boxId}
						tabIndex={-1}
					>
						<legend className="tool-pop-copy" id={titleId}>
							{copy.confirm}
						</legend>
						{body}
					</fieldset>
				) : null}
			</div>
		);
	}

	return (
		<div className="tool" ref={root}>
			<button
				ref={trigger}
				className={small ? "btn btn-ghost btn-sm" : "btn btn-ghost"}
				type="button"
				aria-expanded={confirming}
				aria-haspopup="dialog"
				disabled={busy}
				onClick={() => {
					setError(undefined);
					setConfirming((open) => !open);
				}}
			>
				{copy.button}
			</button>
			{confirming ? (
				<ToolPop labelledBy={titleId}>
					{question}
					{body}
				</ToolPop>
			) : null}
		</div>
	);
}
