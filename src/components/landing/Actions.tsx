"use client";

import { useEffect, useState } from "react";
import { signInDiscord } from "@/auth-actions";
import Link from "@/components/LocaleLink";
import { InviteLink } from "@/components/landing/Invite";
import { usePrefetchOff } from "@/components/landing/SessionSwap";
import { SignInButton, SignInStatus } from "@/components/landing/SignIn";
import { useI18n } from "@/i18n/provider";
import { localePath } from "@/lib/locale-path";
import { safeNext } from "@/lib/safe-next";

export function Actions({
	next,
	signedIn,
	secondary,
	live = false,
}: {
	next: string;
	signedIn: boolean;
	secondary: "taptap" | "invite";
	live?: boolean;
}) {
	const { locale, m } = useI18n();
	const prefetch = usePrefetchOff() ? false : undefined;
	const [target, setTarget] = useState(next);

	useEffect(() => {
		setTarget(next);
		if (!live) return;
		const raw = new URLSearchParams(window.location.search).get("next");
		if (raw) setTarget(localePath(safeNext(raw), locale));
	}, [live, locale, next]);

	if (signedIn) {
		return (
			<>
				<Link
					className="btn btn-primary btn-lg"
					href="/me/b30"
					prefetch={prefetch}
				>
					{m.home.openDesk}
				</Link>
				<InviteLink className="btn btn-ghost btn-lg" />
				<InviteLink className="btn btn-ghost btn-lg" kind="user" />
			</>
		);
	}
	return (
		<>
			<form action={signInDiscord}>
				<input type="hidden" name="next" value={target} />
				<SignInButton className="btn btn-primary btn-lg" />
				<SignInStatus />
			</form>
			{secondary === "taptap" ? (
				<Link
					className="btn btn-ghost btn-lg"
					href={`/login/taptap?${new URLSearchParams({ next: target })}`}
					prefetch={prefetch}
				>
					{m.signInTaptap}
				</Link>
			) : (
				<InviteLink className="btn btn-ghost btn-lg" />
			)}
		</>
	);
}

export function AgreeNote() {
	const { m } = useI18n();
	const a = m.legal.agree;
	return (
		<p className="agree-note">
			{a.before}
			<Link href="/tos" prefetch={false}>
				{a.terms}
			</Link>
			{a.and}
			<Link href="/privacy" prefetch={false}>
				{a.privacy}
			</Link>
			{a.after}
		</p>
	);
}
