"use client";

import { useRouter } from "next/navigation";
import {
	createContext,
	type ReactNode,
	startTransition,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useOptimistic,
	useState,
} from "react";
import { DeskSkeletonView } from "@/components/DeskSkeleton";
import { PageSkeleton } from "@/components/PageSkeleton";
import { focusMain } from "@/components/SkipLink";
import type { ClientMessages } from "@/i18n/messages";
import { useI18n } from "@/i18n/provider";
import {
	navigationTarget,
	type PendingRoute,
	type RouteSkeletonCopy,
	type RouteSkeletonSpec,
} from "@/lib/route-skeleton";

const SKELETON_AFTER_MS = 80;

export type RouteNav = {
	go: (href: string, opts?: { scroll?: boolean; replace?: boolean }) => boolean;
	pending: PendingRoute | undefined;
	shown: PendingRoute | undefined;
};

const RouteNavigationContext = createContext<RouteNav | undefined>(undefined);

export function useRouteNavigation(): RouteNav | undefined {
	return useContext(RouteNavigationContext);
}

function jumpTop() {
	const html = document.documentElement;
	const prev = html.style.scrollBehavior;
	html.style.scrollBehavior = "auto";
	window.scrollTo(0, 0);
	html.style.scrollBehavior = prev;
}

function skeletonLabel(copy: RouteSkeletonCopy, m: ClientMessages): string {
	switch (copy) {
		case "songs":
			return m.songs.loading;
		case "tags":
			return m.tags.loading;
		case "versions":
			return m.versions.loading;
		case "manual":
			return m.manual.loading;
		case "wrapped":
			return m.wrapped.loading;
		default:
			return m.loading;
	}
}

function RouteSkeleton({ spec }: { spec: RouteSkeletonSpec }) {
	const { m } = useI18n();
	if (spec.type === "desk") {
		return (
			<DeskSkeletonView
				kind={spec.kind}
				styleParam={spec.styleParam}
				publicOnly={spec.publicOnly}
				cardsOnly={spec.cardsOnly}
				kinds={spec.kinds}
				game={spec.game}
			/>
		);
	}
	return (
		<PageSkeleton
			className={spec.className}
			label={skeletonLabel(spec.copy, m)}
			lines={spec.lines}
			crumb={spec.crumb}
		/>
	);
}

export function RouteNavigationProvider({ children }: { children: ReactNode }) {
	const router = useRouter();
	const [pending, setPending] = useOptimistic<PendingRoute | undefined>(
		undefined,
	);
	const [late, setLate] = useState(false);

	const go = useCallback(
		(href: string, opts?: { scroll?: boolean; replace?: boolean }) => {
			if (typeof window === "undefined") return false;
			const target = navigationTarget(
				href,
				window.location.href,
				opts?.scroll ?? true,
			);
			if (!target) return false;
			startTransition(() => {
				setPending(target);
				const nav = { scroll: target.scroll };
				if (opts?.replace) router.replace(target.path, nav);
				else router.push(target.path, nav);
			});
			return true;
		},
		[router, setPending],
	);

	const hasPending = Boolean(pending);
	useEffect(() => {
		if (!hasPending) {
			setLate(false);
			return;
		}
		const timer = window.setTimeout(() => setLate(true), SKELETON_AFTER_MS);
		return () => window.clearTimeout(timer);
	}, [hasPending]);

	const shown = late ? pending : undefined;

	useEffect(() => {
		if (!shown) return;
		if (shown.scroll) jumpTop();
		if (document.activeElement === document.body) focusMain();
	}, [shown]);

	const value = useMemo<RouteNav>(
		() => ({ go, pending, shown }),
		[go, pending, shown],
	);

	return (
		<RouteNavigationContext.Provider value={value}>
			{children}
		</RouteNavigationContext.Provider>
	);
}

export function RouteViewport({ children }: { children: ReactNode }) {
	const nav = useContext(RouteNavigationContext);
	return nav?.shown ? <RouteSkeleton spec={nav.shown.spec} /> : children;
}
