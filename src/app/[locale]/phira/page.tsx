import "@/app/styles/phira.css";
import type { Metadata } from "next";
import { Figure } from "@/components/Figure";
import { JsonLd } from "@/components/JsonLd";
import { PhiraPack } from "@/components/PhiraPack";
import { getMessages } from "@/i18n/server";
import { fill } from "@/phi/lib/card-i18n";
import { pageJsonLd, pageMetadata } from "@/server/og-meta";

export const dynamic = "error";

export function generateMetadata(): Promise<Metadata> {
	return pageMetadata("phira", { path: "/phira" });
}

export default async function PhiraPage() {
	const [{ m }, structured] = await Promise.all([
		getMessages(),
		pageJsonLd("phira", { path: "/phira", type: "WebApplication" }),
	]);
	const f = m.figures;
	return (
		<main id="content" className="page page-split">
			<JsonLd data={structured} />
			<div className="page-main">
				<PhiraPack />
			</div>
			<aside className="page-aside">
				<Figure
					name="pez"
					label={fill(f.label, { n: 1 })}
					caption={f.pez.caption}
					parts={f.pez.parts}
				/>
			</aside>
		</main>
	);
}
