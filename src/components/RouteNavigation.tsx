"use client";

import { usePathname, useRouter } from "next/navigation";
import {
	createContext,
	type ReactNode,
	startTransition,
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useOptimistic,
	useState,
} from "react";
import { flushSync } from "react-dom";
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
import { noteCommit, openRoute, watchHistory } from "@/lib/shared-element";

const SKELETON_AFTER_MS = 80;
const SHARED = ["shared"];

type Pending = PendingRoute & { instant?: boolean; title?: string };

export type RouteNav = {
	go: (
		href: string,
		opts?: { scroll?: boolean; replace?: boolean; from?: Element | null },
	) => boolean;
	pending: Pending | undefined;
	shown: Pending | undefined;
};

const RouteNavigationContext = createContext<RouteNav | undefined>(undefined);

export function useRouteNavigation(): RouteNav | undefined {
	return useContext(RouteNavigationContext);
}

function jumpTop() {
	window.scrollTo({ left: 0, top: 0, behavior: "instant" });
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

function RouteSkeleton({
	spec,
	title,
}: {
	spec: RouteSkeletonSpec;
	title?: string;
}) {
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
			hero={spec.className === "song-page" ? "song" : undefined}
			title={title}
		/>
	);
}

export function RouteNavigationProvider({ children }: { children: ReactNode }) {
	const router = useRouter();
	const pathname = usePathname();
	const [pending, setPending] = useOptimistic<Pending | undefined>(undefined);
	const [late, setLate] = useState(false);

	useEffect(() => watchHistory(), []);

	useLayoutEffect(() => {
		if (pathname) noteCommit();
	}, [pathname]);

	const go = useCallback(
		(
			href: string,
			opts?: { scroll?: boolean; replace?: boolean; from?: Element | null },
		) => {
			if (typeof window === "undefined") return false;
			const target = navigationTarget(
				href,
				window.location.href,
				opts?.scroll ?? true,
			);
			if (!target) return false;
			const flight =
				opts?.from && !opts.replace
					? openRoute(opts.from, target.path)
					: undefined;
			const run = () =>
				startTransition(() => {
					setPending(
						flight ? { ...target, instant: true, title: flight.title } : target,
					);
					const nav = flight
						? { scroll: target.scroll, transitionTypes: SHARED }
						: { scroll: target.scroll };
					if (opts?.replace) router.replace(target.path, nav);
					else router.push(target.path, nav);
				});
			if (!flight) {
				run();
				return true;
			}
			try {
				flushSync(run);
			} finally {
				flight.launch();
			}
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

	const shown = late || pending?.instant ? pending : undefined;

	useLayoutEffect(() => {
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
	return nav?.shown ? (
		<RouteSkeleton spec={nav.shown.spec} title={nav.shown.title} />
	) : (
		children
	);
}
