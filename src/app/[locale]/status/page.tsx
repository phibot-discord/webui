import "@/app/styles/status.css";
import "@/app/styles/phira.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/JsonLd";
import { StatusBoard } from "@/components/status/StatusBoard";
import { isLocale } from "@/i18n/config";
import { pageJsonLd, pageMetadata } from "@/server/og-meta";
import { keepLastPage, loadStatus } from "@/server/status";

export const dynamic = "error";
export const revalidate = 300;

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("status", { path: "/status" });
}

export default async function StatusPage({
	params,
}: {
	params: Promise<{ locale: string }>;
}) {
	const { locale } = await params;
	if (!isLocale(locale)) notFound();
	const [data, structured] = await Promise.all([
		loadStatus(),
		pageJsonLd("status", { path: "/status", type: "WebPage" }),
	]);
	if (!data && keepLastPage(process.env)) {
		throw new Error("status source unavailable, keeping the last page");
	}
	return (
		<main id="content" className="page status-board">
			<JsonLd data={structured} />
			<StatusBoard data={data} refreshMs={revalidate * 1000} />
		</main>
	);
}
