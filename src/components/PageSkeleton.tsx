export function PageSkeleton({
	className,
	label,
	lines = 6,
	crumb = false,
}: {
	className: string;
	label: string;
	lines?: number;
	crumb?: boolean;
}) {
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
				{crumb ? <span className="sk sk-crumb" /> : null}
				<span className="sk sk-title" />
				<span className="sk sk-lede" />
				<div className="sk-lines">
					{[...Array(lines).keys()].map((n) => (
						<span key={n} className="sk sk-line" />
					))}
				</div>
			</div>
		</main>
	);
}
