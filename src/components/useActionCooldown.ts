"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { subscribeSaveRefresh } from "@/lib/save-refresh";

const NO_COOLDOWN = process.env.NODE_ENV === "development";

export function useActionCooldown(
	cooldownMs: number,
	getStoredUntil: () => number,
) {
	const [now, setNow] = useState(0);
	const [prevCooldown, setPrevCooldown] = useState<number | null>(null);
	const [serverUntil, setServerUntil] = useState(0);
	const [message, setMessage] = useState<string>();
	const stored = useSyncExternalStore(
		subscribeSaveRefresh,
		getStoredUntil,
		() => 0,
	);
	const storedUntil = NO_COOLDOWN ? 0 : stored;

	if (prevCooldown !== cooldownMs) {
		setPrevCooldown(cooldownMs);
		if (cooldownMs > 0)
			setServerUntil((t) => Math.max(t, Date.now() + cooldownMs));
	}

	const until = Math.max(serverUntil, storedUntil);
	const remaining = now ? Math.max(0, until - now) : Math.max(0, cooldownMs);
	const cooling = remaining > 0;

	useEffect(() => {
		const tick = () => setNow(Date.now());
		queueMicrotask(tick);
		if (!cooling) return;
		const id = window.setInterval(tick, 250);
		return () => window.clearInterval(id);
	}, [cooling]);

	return {
		remaining,
		cooling,
		message,
		showError: (text: string) => setMessage(text),
		clearError: () => setMessage(undefined),
	};
}
