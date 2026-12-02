import { authed } from "@/server/authed";
import { jsonError } from "@/server/http";
import { backupFile } from "@/server/save-relay";
import { relayRefused } from "@/server/save-relay-http";

const FILE_ID = /^[0-9a-f]{24}$/;

export async function GET(request: Request) {
	return authed(async (userId) => {
		const no = relayRefused(userId);
		if (no) return no;
		const id = new URL(request.url).searchParams.get("id") ?? "";
		if (!FILE_ID.test(id)) return jsonError(400, "bad_request", "bad_request");
		const file = await backupFile(userId, id);
		if ("error" in file) return jsonError(file.status, file.error, file.error);
		const at = file.at ? new Date(file.at) : new Date();
		const day = Number.isNaN(at.getTime())
			? "save"
			: at.toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
		return new Response(file.bytes, {
			headers: {
				"Content-Type": "application/zip",
				"Content-Disposition": `attachment; filename="phibot-save-${day}.zip"`,
				"Cache-Control": "private, no-store",
			},
		});
	});
}
