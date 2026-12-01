import { timingSafeEqual } from "node:crypto";
import { cloudSyncKey, isCloudSyncToken } from "@/phi/lib/cloud-sync";
import { bindCloudSync } from "@/server/bind";

export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };

function refuse(status: number, code: string, detail?: string) {
	return Response.json({ code, detail }, { status, headers: NO_STORE });
}

function keyMatches(header: string | null, key: string): boolean {
	const got = Buffer.from(header ?? "");
	const want = Buffer.from(`Bearer ${key}`);
	return got.length === want.length && timingSafeEqual(got, want);
}

export async function POST(request: Request) {
	const key = cloudSyncKey();
	if (!key) return refuse(404, "not_found");
	if (!keyMatches(request.headers.get("authorization"), key))
		return refuse(401, "unauthorized");
	const body = (await request.json().catch(() => ({}))) as {
		discordId?: unknown;
		sessionToken?: unknown;
	};
	const userId = typeof body.discordId === "string" ? body.discordId : "";
	if (!/^\d{5,25}$/.test(userId) || !isCloudSyncToken(body.sessionToken))
		return refuse(400, "bad_request");
	const result = await bindCloudSync(userId, body.sessionToken);
	if ("error" in result)
		return refuse(result.status, result.error, result.detail);
	return Response.json(result, { headers: NO_STORE });
}
