import { timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_CUSTOM_PATHS = 20;

const CATALOG_PAGE_PATHS = [
	"/[locale]/songs",
	"/[locale]/songs/[id]",
	"/[locale]/files-static/[[...slug]]",
	"/[locale]/charts",
	"/[locale]/tiers",
	"/[locale]/tiers-level/[level]",
	"/[locale]/tags",
	"/[locale]/versions-public",
	"/[locale]/timing",
	"/[locale]/save-guide",
] as const;

function revalidateKey(): string {
	return (
		process.env.PHI_REVALIDATE_SECRET?.trim() ||
		process.env.PHI_SYNC_SECRET?.trim() ||
		""
	);
}

function keyMatches(header: string | null, key: string): boolean {
	const got = Buffer.from(header ?? "");
	const want = Buffer.from(`Bearer ${key}`);
	return got.length === want.length && timingSafeEqual(got, want);
}

function refuse(status: number, code: string) {
	return Response.json({ code }, { status, headers: NO_STORE });
}

export async function POST(request: Request) {
	const key = revalidateKey();
	if (!key) return refuse(404, "not_found");
	if (!keyMatches(request.headers.get("authorization"), key)) {
		return refuse(401, "unauthorized");
	}
	const body = (await request.json().catch(() => ({}))) as {
		paths?: unknown;
	};
	const revalidated: string[] = [];
	if (Array.isArray(body.paths) && body.paths.length > 0) {
		const valid = body.paths
			.filter(
				(p): p is string =>
					typeof p === "string" && p.startsWith("/") && p.length <= 200,
			)
			.slice(0, MAX_CUSTOM_PATHS);
		if (!valid.length) return refuse(400, "bad_request");
		for (const p of valid) {
			revalidatePath(p, p.includes("[") ? "page" : undefined);
			revalidated.push(p);
		}
	} else {
		for (const p of CATALOG_PAGE_PATHS) {
			revalidatePath(p, "page");
			revalidated.push(p);
		}
		revalidatePath("/sitemap.xml");
		revalidated.push("/sitemap.xml");
	}
	return Response.json({ ok: true, revalidated }, { headers: NO_STORE });
}
