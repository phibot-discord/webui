import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/LocaleLink";
import { getMessages } from "@/i18n/server";
import { cloudSyncCaUrl, cloudSyncReady } from "@/phi/lib/cloud-sync";
import { pageMetadata } from "@/server/og-meta";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
	const { m } = await getMessages();
	return pageMetadata("account", {
		noindex: true,
		path: "/save-guide",
		title: m.saveGuide.title,
		description: m.saveGuide.lede,
	});
}

function Steps({ steps }: { steps: string[] }) {
	return (
		<ol className="guide-steps">
			{steps.map((step) => (
				<li key={step}>{step}</li>
			))}
		</ol>
	);
}

export default async function SaveGuidePage() {
	if (!cloudSyncReady()) notFound();
	const { m } = await getMessages();
	const t = m.saveGuide;
	const caUrl = cloudSyncCaUrl();
	return (
		<main id="content" className="page page-bind">
			<article className="bind-panel account-panel save-guide">
				<h1>{t.title}</h1>
				<p className="lede">{t.lede}</p>
				<section className="account-method">
					<h2>{t.needTitle}</h2>
					<ul className="guide-steps">
						{t.need.map((item) => (
							<li key={item}>{item}</li>
						))}
					</ul>
				</section>
				<section className="account-method">
					<h2>{t.tunnelTitle}</h2>
					<Steps steps={t.tunnelSteps} />
					<p className="field-hint">{t.tunnelNote}</p>
					<Link
						className="btn btn-primary"
						href="/account/device"
						prefetch={false}
					>
						{t.tunnelOpen}
					</Link>
				</section>
				<section className="account-method">
					<h2>{t.certTitle}</h2>
					<p>{t.certLede}</p>
					<a className="btn btn-ghost" href={caUrl}>
						{t.certDownload}
					</a>
					<h3>{t.androidTitle}</h3>
					<Steps steps={t.androidSteps} />
					<p className="field-hint">{t.androidNote}</p>
					<h3>{t.iosTitle}</h3>
					<Steps steps={t.iosSteps} />
					<p className="field-hint">{t.iosNote}</p>
				</section>
				<section className="account-method">
					<h2>{t.syncTitle}</h2>
					<Steps steps={t.syncSteps} />
				</section>
				<section className="account-method">
					<h2>{t.bindTitle}</h2>
					<p>{t.bindBody}</p>
				</section>
				<section className="account-method">
					<h2>{t.troubleTitle}</h2>
					<ul className="guide-steps">
						{t.trouble.map((item) => (
							<li key={item}>{item}</li>
						))}
					</ul>
				</section>
				<p>
					<Link
						className="btn btn-ghost btn-sm"
						href="/account/device"
						prefetch={false}
					>
						{t.back}
					</Link>
				</p>
			</article>
		</main>
	);
}
