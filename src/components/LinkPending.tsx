"use client";

import { useLinkStatus } from "next/link";
import { useRouteNavigation } from "@/components/RouteNavigation";
import { useI18n } from "@/i18n/provider";
import { pendingMatchesHref } from "@/lib/route-skeleton";

export function LinkPending({
	className,
	href,
}: {
	className: string;
	href?: string;
}) {
	const { pending } = useLinkStatus();
	const { locale } = useI18n();
	const nav = useRouteNavigation();
	const active =
		pending ||
		(href !== undefined && pendingMatchesHref(nav?.pending, href, locale));
	return active ? <span className={className} aria-hidden="true" /> : null;
}
