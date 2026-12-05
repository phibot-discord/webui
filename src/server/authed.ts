import { sessionUserId } from "@/auth";
import { assertSameOrigin } from "./http";
import { localizedError } from "./i18n-http";
import { withDiscordUid } from "./logger";

export async function authed(
	fn: (userId: string) => Response | Promise<Response>,
	request?: Request,
): Promise<Response> {
	if (request) {
		const denied = assertSameOrigin(request);
		if (denied) return denied;
	}
	const userId = await sessionUserId();
	if (!userId) return localizedError(401, "unauthorized");
	return await withDiscordUid(userId, () => fn(userId));
}
