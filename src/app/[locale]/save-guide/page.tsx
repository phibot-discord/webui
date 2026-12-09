import "@/app/styles/bind.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { GuideTabs } from "@/components/GuideTabs";
import {
	CheckCircle,
	LockSimple,
	ShareNetwork,
	UserCircle,
} from "@/components/icons";
import Link from "@/components/LocaleLink";
import { getMessages } from "@/i18n/server";
import { GUIDE_VIDEOS } from "@/lib/save-guide-videos";
import { cloudSyncCaUrl, cloudSyncReady } from "@/phi/lib/cloud-sync";
import { pageMetadata } from "@/server/og-meta";
import { publicObjectUrl } from "@/server/r2";

export const revalidate = 604800;

export async function generateMetadata(): Promise<Metadata> {
	const { m } = await getMessages();
	return pageMetadata("account", {
		noindex: true,
		path: "/save-guide",
		title: m.saveGuide.title,
		description: m.saveGuide.lede,
	});
}

const bare = (title: string) => title.replace(/^\d+\.\s*/, "");

function Steps({ steps }: { steps: string[] }) {
	return (
		<ol className="guide-steps">
			{steps.map((step) => (
				<li key={step}>{step}</li>
			))}
		</ol>
	);
}

function Checks({ items }: { items: string[] }) {
	return (
		<ul className="guide-checks">
			{items.map((item) => (
				<li key={item}>
					<CheckCircle size={20} weight="fill" aria-hidden />
					<span>{item}</span>
				</li>
			))}
		</ul>
	);
}

function Step({
	n,
	id,
	title,
	children,
}: {
	n: number;
	id?: string;
	title: string;
	children: ReactNode;
}) {
	return (
		<li className="guide-step" id={id}>
			<span className="guide-step-num" aria-hidden="true">
				{n}
			</span>
			<div className="guide-step-body">
				<h3>{bare(title)}</h3>
				{children}
			</div>
		</li>
	);
}

function question(item: string): [string, string] {
	const at = item.search(/[:：]/);
	return at > 0 ? [item.slice(0, at), item.slice(at + 1).trim()] : [item, ""];
}

const HOW_ICONS = [
	<ShareNetwork key="tunnel" size={22} />,
	<LockSimple key="certificate" size={22} weight="bold" />,
	<UserCircle key="discord" size={22} weight="duotone" />,
];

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
	const toc = [
		{ id: "how", label: t.howTitle },
		{ id: "need", label: t.needTitle },
		...(videos.length ? [{ id: "watch", label: t.videosTitle }] : []),
		{ id: "steps", label: t.stepsTitle },
		{ id: "after", label: t.afterTitle },
		{ id: "trouble", label: t.troubleTitle },
	];
	return (
		<main id="content" className="page page-guide">
			<header className="guide-hero">
				<p className="save-eyebrow">{t.eyebrow}</p>
				<h1>{t.title}</h1>
				<p className="lede">{t.lede}</p>
				<ul className="guide-facts">
					{t.facts.map((fact) => (
						<li key={fact}>
							<CheckCircle size={16} weight="fill" aria-hidden />
							{fact}
						</li>
					))}
				</ul>
				<div className="guide-hero-actions">
					<Link
						className="btn btn-primary"
						href="/account/tunnels"
						prefetch={false}
					>
						{t.tunnelOpen}
					</Link>
					<a className="btn btn-ghost" href={caUrl}>
						<LockSimple size={18} weight="bold" aria-hidden />
						{t.certDownload}
					</a>
				</div>
			</header>
			<div className="guide-layout">
				<nav className="guide-toc" aria-label={t.toc}>
					<p>{t.toc}</p>
					<ol>
						{toc.map((item) => (
							<li key={item.id}>
								<a href={`#${item.id}`}>{item.label}</a>
							</li>
						))}
					</ol>
				</nav>
				<div className="guide-body">
					<section id="how" aria-labelledby="how-title">
						<h2 id="how-title">{t.howTitle}</h2>
						<ul className="guide-cards">
							{t.how.map((item, i) => (
								<li key={item}>
									<span className="guide-card-icon" aria-hidden="true">
										{HOW_ICONS[i]}
									</span>
									<span>{item}</span>
								</li>
							))}
						</ul>
					</section>
					<section id="need" aria-labelledby="need-title">
						<h2 id="need-title">{t.needTitle}</h2>
						<Checks items={t.need} />
					</section>
					{videos.length ? (
						<section id="watch" aria-labelledby="watch-title">
							<h2 id="watch-title">{t.videosTitle}</h2>
							<GuideTabs
								label={t.videosTitle}
								appleTab="ipad"
								tabs={videos.map((v) => ({
									id: v.id,
									label: v.id === "android" ? t.videoAndroid : t.videoIpad,
									content: (
										<figure className="guide-video">
											<video
												controls
												muted
												playsInline
												preload="none"
												crossOrigin="anonymous"
												poster={v.poster}
												width={v.width}
												height={v.height}
											>
												<source src={v.src} type="video/mp4" />
											</video>
										</figure>
									),
								}))}
							/>
						</section>
					) : null}
					<section id="steps" aria-labelledby="steps-title">
						<h2 id="steps-title">{t.stepsTitle}</h2>
						<ol className="guide-stepper">
							<Step n={1} title={t.step1Title}>
								<Steps steps={t.step1} />
							</Step>
							<Step n={2} title={t.step2Title}>
								<Steps steps={t.step2} />
								<p className="guide-note">{t.step2Note}</p>
								<Link
									className="btn btn-primary"
									href="/account/tunnels"
									prefetch={false}
								>
									{t.tunnelOpen}
								</Link>
							</Step>
							<Step n={3} id="certificate" title={t.step3Title}>
								<p>{t.step3Lede}</p>
								<a className="btn btn-ghost" href={caUrl}>
									<LockSimple size={18} weight="bold" aria-hidden />
									{t.certDownload}
								</a>
								<GuideTabs
									label={t.certTabs}
									appleTab="ios"
									tabs={[
										{
											id: "android",
											label: t.androidTitle,
											content: (
												<>
													<Steps steps={t.androidSteps} />
													<p className="guide-note">{t.androidNote}</p>
												</>
											),
										},
										{
											id: "ios",
											label: t.iosTitle,
											content: (
												<>
													<Steps steps={t.iosSteps} />
													<p className="guide-note">{t.iosNote}</p>
												</>
											),
										},
									]}
								/>
							</Step>
							<Step n={4} title={t.step4Title}>
								<Steps steps={t.step4} />
							</Step>
							<Step n={5} title={t.step5Title}>
								<p>{t.step5Body}</p>
							</Step>
						</ol>
					</section>
					<section id="after" aria-labelledby="after-title">
						<h2 id="after-title">{t.afterTitle}</h2>
						<Checks items={t.after} />
					</section>
					<section id="trouble" aria-labelledby="trouble-title">
						<h2 id="trouble-title">{t.troubleTitle}</h2>
						<div className="guide-faq">
							{t.trouble.map((item) => {
								const [q, a] = question(item);
								return (
									<details key={item}>
										<summary>{q}</summary>
										{a ? <p>{a}</p> : null}
									</details>
								);
							})}
						</div>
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
				</div>
			</div>
		</main>
	);
}
