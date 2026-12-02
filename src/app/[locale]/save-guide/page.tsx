import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/LocaleLink";
import { getMessages } from "@/i18n/server";
import { GUIDE_VIDEOS } from "@/lib/save-guide-videos";
import { cloudSyncCaUrl, cloudSyncReady } from "@/phi/lib/cloud-sync";
import { pageMetadata } from "@/server/og-meta";
import { publicObjectUrl } from "@/server/r2";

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

function Points({ points }: { points: string[] }) {
	return (
		<ul className="guide-steps">
			{points.map((point) => (
				<li key={point}>{point}</li>
			))}
		</ul>
	);
}

export default async function SaveGuidePage() {
	if (!cloudSyncReady()) notFound();
	const { m } = await getMessages();
	const t = m.saveGuide;
	const caUrl = cloudSyncCaUrl();
	const videos = GUIDE_VIDEOS.flatMap((v) => {
		const src = publicObjectUrl(v.video);
		const poster = publicObjectUrl(v.poster);
		return src ? [{ ...v, src, poster }] : [];
	});
	return (
		<main id="content" className="page page-bind">
			<article className="bind-panel account-panel save-guide">
				<h1>{t.title}</h1>
				<p className="lede">{t.lede}</p>
				<section className="account-method">
					<h2>{t.howTitle}</h2>
					<Points points={t.how} />
				</section>
				<section className="account-method">
					<h2>{t.needTitle}</h2>
					<Points points={t.need} />
				</section>
				{videos.length ? (
					<section className="account-method">
						<h2>{t.videosTitle}</h2>
						<div className="guide-videos">
							{videos.map((v) => (
								<figure key={v.id} className={`guide-video is-${v.id}`}>
									<video
										controls
										muted
										playsInline
										preload="none"
										poster={v.poster}
										width={v.width}
										height={v.height}
									>
										<source src={v.src} type="video/mp4" />
									</video>
									<figcaption>
										{v.id === "android" ? t.videoAndroid : t.videoIpad}
									</figcaption>
								</figure>
							))}
						</div>
						<p className="field-hint">{t.videosNote}</p>
					</section>
				) : null}
				<section className="account-method">
					<h2>{t.step1Title}</h2>
					<Steps steps={t.step1} />
				</section>
				<section className="account-method">
					<h2>{t.step2Title}</h2>
					<Steps steps={t.step2} />
					<p className="field-hint">{t.step2Note}</p>
					<Link
						className="btn btn-primary"
						href="/account/tunnels"
						prefetch={false}
					>
						{t.tunnelOpen}
					</Link>
				</section>
				<section className="account-method">
					<h2 id="certificate">{t.step3Title}</h2>
					<p>{t.step3Lede}</p>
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
					<h2>{t.step4Title}</h2>
					<Steps steps={t.step4} />
				</section>
				<section className="account-method">
					<h2>{t.step5Title}</h2>
					<p>{t.step5Body}</p>
				</section>
				<section className="account-method">
					<h2>{t.afterTitle}</h2>
					<Points points={t.after} />
				</section>
				<section className="account-method">
					<h2>{t.troubleTitle}</h2>
					<Points points={t.trouble} />
				</section>
				<p>
					<Link
						className="btn btn-ghost btn-sm"
						href="/account/tunnels"
						prefetch={false}
					>
						{t.back}
					</Link>
				</p>
			</article>
		</main>
	);
}
