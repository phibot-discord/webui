import { auth } from "@/auth";
import { avatarImage, rememberDiscordAvatar } from "@/server/avatar";
import { runInBackground } from "@/server/background";
import { withDiscordUid } from "@/server/logger";
import {
	offloadKey,
	offloadToR2,
	r2OffloadReady,
	r2RedirectResponse,
} from "@/server/r2-offload";

export const dynamic = "force-dynamic";

function inlineAvatar(body: Uint8Array, contentType: string): Response {
	return new Response(new Uint8Array(body), {
		headers: {
			"Content-Type": contentType,
			"Cache-Control": "private, max-age=2592000, immutable",
			"X-Content-Type-Options": "nosniff",
		},
	});
}

export async function GET() {
	const session = await auth();
	const userId = session?.user?.id;
	const src = session?.user?.image;
	if (!userId || !src) return new Response(null, { status: 404 });
	return withDiscordUid(userId, async () => {
		runInBackground(rememberDiscordAvatar(userId, src, { replace: false }));
		if (r2OffloadReady()) {
			const res = await offloadToR2({
				key: offloadKey("avatar-cache", src),
				version: "1",
				probeHead: true,
				load: async () => {
					const image = await avatarImage(src);
					return image
						? { body: image.body, contentType: image.type }
						: undefined;
				},
			});
			if (res.kind === "redirect") {
				return r2RedirectResponse(res.url, "private, max-age=86400");
			}
			if (res.kind === "missing") {
				return new Response(null, {
					status: 404,
					headers: { "Cache-Control": "no-store" },
				});
			}
			return inlineAvatar(res.body, res.contentType);
		}
		const image = await avatarImage(src);
		if (!image)
			return new Response(null, {
				status: 404,
				headers: { "Cache-Control": "no-store" },
			});
		return inlineAvatar(image.body, image.type);
	});
}
