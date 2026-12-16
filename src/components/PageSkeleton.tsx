"use client";

import { useSyncExternalStore } from "react";
import { sharedTitle } from "@/lib/shared-element";

const META = [0, 1, 2, 3, 4];

function quiet() {
	return () => {};
}

function SongHero({ title }: { title: string }) {
	return (
		<>
			<p className="song-back">
				<span className="sk sk-back" />
			</p>
			<header className="song-head" data-shared-hero="">
				<span className="song-jacket sk-jacket" data-shared-part="art" />
				<div className="song-id">
					{title ? (
						<h1 data-shared-part="title">{title}</h1>
					) : (
						<span className="sk sk-title" />
					)}
					<dl className="song-meta">
						{META.map((n) => (
							<div key={n}>
								<dt>
									<span className="sk sk-term" />
								</dt>
								<dd>
									<span className="sk sk-value" />
								</dd>
							</div>
						))}
					</dl>
					<div className="song-actions">
						<span className="sk sk-btn" />
						<span className="sk sk-btn" />
					</div>
				</div>
			</header>
		</>
	);
}

export function PageSkeleton({
	className,
	label,
	lines = 6,
	crumb = false,
	hero,
	title,
}: {
	className: string;
	label: string;
	lines?: number;
	crumb?: boolean;
	hero?: "song";
	title?: string;
}) {
	const stored = useSyncExternalStore(
		quiet,
		() => (hero ? sharedTitle(window.location.pathname) : ""),
		() => "",
	);
	return (
		<main
			id="content"
			className={className ? `page ${className}` : "page"}
			aria-busy="true"
		>
			<p className="sr-only" role="status">
				{label}
			</p>
			<div className="page-skeleton" aria-hidden="true">
				{hero ? (
					<SongHero title={title || stored} />
				) : (
					<>
						{crumb ? <span className="sk sk-crumb" /> : null}
						<span className="sk sk-title" />
						<span className="sk sk-lede" />
					</>
				)}
				<div className="sk-lines">
					{[...Array(lines).keys()].map((n) => (
						<span key={n} className="sk sk-line" />
					))}
				</div>
			</div>
		</main>
	);
}
