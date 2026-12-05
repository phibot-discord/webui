"use client";

import { useParams, useSearchParams } from "next/navigation";
import { defaultCardSize } from "@/components/card-shape";
import { GameSwitch } from "@/components/GameSwitch";
import { useI18n } from "@/i18n/provider";
import type { RouteSkeletonGame } from "@/lib/route-skeleton";
import { parseCardStyle } from "@/phi/lib/card-styles";
import {
	CARD_KINDS,
	CARD_PAGES,
	type CardKind,
	isCardKind,
	isPublicKind,
	TOOL_PAGES,
} from "@/server/card-kinds";

export function DeskSkeletonView({
	kind,
	styleParam,
	publicOnly = false,
	cardsOnly = false,
	kinds,
	game,
}: {
	kind: string;
	styleParam?: string | null;
	publicOnly?: boolean;
	cardsOnly?: boolean;
	kinds?: readonly CardKind[];
	game?: RouteSkeletonGame;
}) {
	const { m } = useI18n();
	const tool = TOOL_PAGES.some((p) => p.id === kind);
	const page = tool || CARD_PAGES.some((p) => p.id === kind);
	const [w, h] = defaultCardSize(kind, parseCardStyle(kind, styleParam));
	const tabs = kinds
		? [...kinds]
		: publicOnly
			? CARD_KINDS.filter((key) => isPublicKind(key))
			: cardsOnly
				? [...CARD_KINDS]
				: [...CARD_KINDS, ...CARD_PAGES.map((p) => p.id)];
	return (
		<main id="content" className="page desk desk-skeleton" aria-busy="true">
			<p className="sr-only" role="status">
				{m.me.loading}
			</p>
			{game ? (
				<GameSwitch active={game} kind={isCardKind(kind) ? kind : undefined} />
			) : null}
			<div className="desk-mast" aria-hidden="true">
				<div className="desk-id">
					<span className="sk sk-name" />
					<span className="sk sk-meta" />
				</div>
				<div className="desk-tools">
					<span className="sk sk-btn sk-btn-wide" />
					<span className="sk sk-btn" />
					<span className="sk sk-btn" />
				</div>
			</div>
			{tool ? null : (
				<ul className="card-nav" aria-hidden="true">
					{tabs.map((key) => (
						<li key={key}>
							<span className="sk-tab" data-current={key === kind || undefined}>
								{m.nav[key]}
							</span>
						</li>
					))}
				</ul>
			)}
			{page ? (
				<div className="sk-lines" aria-hidden="true">
					{[0, 1, 2, 3, 4, 5].map((n) => (
						<span key={n} className="sk sk-line" />
					))}
				</div>
			) : (
				<>
					<div className="card-toolbar" aria-hidden="true">
						<span className="sk sk-btn sk-btn-wide" />
						<span className="sk sk-btn sk-btn-icon" />
					</div>
					<div
						className="frame sk-frame"
						aria-hidden="true"
						data-tall={h / w > 3 || undefined}
						style={{ aspectRatio: `${w} / ${h}` }}
					/>
				</>
			)}
		</main>
	);
}

export function DeskSkeleton({
	current,
	publicOnly = false,
	cardsOnly = false,
	kinds,
	game,
}: {
	current?: string;
	publicOnly?: boolean;
	cardsOnly?: boolean;
	kinds?: readonly CardKind[];
	game?: RouteSkeletonGame;
}) {
	const params = useParams<{ kind?: string }>();
	const query = useSearchParams();
	const kind = current ?? params?.kind ?? "b30";
	return (
		<DeskSkeletonView
			kind={kind}
			styleParam={query?.get("style")}
			publicOnly={publicOnly}
			cardsOnly={cardsOnly}
			kinds={kinds}
			game={game}
		/>
	);
}
