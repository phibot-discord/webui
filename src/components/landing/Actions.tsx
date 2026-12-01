"use client";

import { signInDiscord } from "@/auth-actions";
import Link from "@/components/LocaleLink";
import { InviteLink } from "@/components/landing/Invite";
import { usePrefetchOff } from "@/components/landing/SessionSwap";
import { SignInButton, SignInStatus } from "@/components/landing/SignIn";
import { useI18n } from "@/i18n/provider";

export function Actions({
	next,
	signedIn,
	secondary,
}: {
	next: string;
	signedIn: boolean;
	secondary: "taptap" | "invite";
}) {
	const { m } = useI18n();
	const prefetch = usePrefetchOff() ? false : undefined;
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
				<input type="hidden" name="next" value={next} />
				<SignInButton className="btn btn-primary btn-lg" />
				<SignInStatus />
			</form>
			{secondary === "taptap" ? (
				<Link
					className="btn btn-ghost btn-lg"
					href={`/login/taptap?${new URLSearchParams({ next })}`}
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
