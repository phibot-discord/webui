import { redirect } from "next/navigation";
import { localeHref } from "@/i18n/server";

export const dynamic = "force-dynamic";

export default async function DevicePage() {
	redirect(await localeHref("/account/tunnels"));
}
