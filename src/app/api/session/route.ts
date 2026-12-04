import { auth } from "@/auth";
import { SIGNED_OUT } from "@/lib/header-session";
import { headerSession } from "@/server/header-session";
import { privateJson } from "@/server/http";

export const dynamic = "force-dynamic";

const SESSION_COOKIE =
	/(?:^|;\s*)(?:__Secure-|__Host-)?authjs\.session-token(?:\.\d+)?=/;

export async function GET(request: Request) {
	if (!SESSION_COOKIE.test(request.headers.get("cookie") ?? "")) {
		return privateJson(SIGNED_OUT);
	}
	return privateJson(headerSession(await auth()));
}
