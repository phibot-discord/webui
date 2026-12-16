"use client";

import NextLink from "next/link";
import { type ComponentProps, useRef } from "react";
import { useRouteNavigation } from "@/components/RouteNavigation";
import { useI18n } from "@/i18n/provider";
import { localePath } from "@/lib/locale-path";
import { returnInstead } from "@/lib/shared-element";

function stringHref(
	to: ComponentProps<typeof NextLink>["href"],
): string | undefined {
	if (typeof to === "string") return to;
	if (!to.pathname) return undefined;
	const params = new URLSearchParams();
	if (to.query && typeof to.query === "object") {
		for (const [k, v] of Object.entries(to.query)) {
			if (v == null) continue;
			if (Array.isArray(v)) {
				for (const item of v) params.append(k, String(item));
			} else {
				params.set(k, String(v));
			}
		}
	}
	const qs =
		typeof to.query === "string"
			? to.query.replace(/^\?/, "")
			: params.toString();
	const hash = to.hash
		? to.hash.startsWith("#")
			? to.hash
			: `#${to.hash}`
		: "";
	return `${to.pathname}${qs ? `?${qs}` : ""}${hash}`;
}

export default function Link({
	href,
	prefetch = false,
	onNavigate,
	onClick,
	replace,
	scroll,
	...props
}: ComponentProps<typeof NextLink>) {
	const { locale } = useI18n();
	const nav = useRouteNavigation();
	const clicked = useRef<HTMLAnchorElement | null>(null);
	const to =
		typeof href === "string"
			? localePath(href, locale)
			: {
					...href,
					pathname: href.pathname && localePath(href.pathname, locale),
				};
	const target = nav ? stringHref(to) : undefined;
	return (
		<NextLink
			{...props}
			prefetch={prefetch}
			replace={replace}
			scroll={scroll}
			href={to}
			onClick={(e) => {
				clicked.current = e.currentTarget;
				onClick?.(e);
			}}
			onNavigate={
				onNavigate || target
					? (e) => {
							const from = clicked.current;
							clicked.current = null;
							let prevented = false;
							if (onNavigate) {
								onNavigate({
									preventDefault() {
										prevented = true;
										e.preventDefault();
									},
								});
							}
							if (prevented || !target) return;
							if (
								from?.hasAttribute("data-shared-back") &&
								returnInstead(target)
							) {
								e.preventDefault();
								return;
							}
							if (nav?.go(target, { scroll, replace, from })) {
								e.preventDefault();
							}
						}
					: undefined
			}
		/>
	);
}
