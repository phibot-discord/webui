"use client";

import Link from "@/components/LocaleLink";
import { useI18n } from "@/i18n/provider";
import { isPhiraCommunityKind } from "@/lib/phira-community";
import type { CardKind } from "@/server/card-kinds";

export function GameSwitch({
	active,
	kind,
	className,
}: {
	active: "phigros" | "phira" | "community";
	kind?: CardKind;
	className?: string;
}) {
	const { m } = useI18n();
	const phigrosHref = kind ? `/me/${kind}` : "/me";
	const phiraHref = kind ? `/me/phira/${kind}` : "/me/phira";
	const communityHref = kind
		? `/me/phira-community/${isPhiraCommunityKind(kind) ? kind : "b30"}`
		: "/me/phira-community";
	return (
		<nav
			className={`game-switch${className ? ` ${className}` : ""}`}
			aria-label={m.phiraAccount.switchLabel}
		>
			<div className="game-switch-track">
				<Link
					href={phigrosHref}
					prefetch={false}
					className={`game-switch-tab${active === "phigros" ? " is-active" : ""}`}
					aria-current={active === "phigros" ? "page" : undefined}
				>
					{m.phiraAccount.phigros}
				</Link>
				<Link
					href={phiraHref}
					prefetch={false}
					className={`game-switch-tab${active === "phira" ? " is-active" : ""}`}
					aria-current={active === "phira" ? "page" : undefined}
				>
					{m.phiraAccount.phira}
				</Link>
				<Link
					href={communityHref}
					prefetch={false}
					className={`game-switch-tab${active === "community" ? " is-active" : ""}`}
					aria-current={active === "community" ? "page" : undefined}
				>
					{m.phiraCommunity.tab}
				</Link>
			</div>
		</nav>
	);
}
