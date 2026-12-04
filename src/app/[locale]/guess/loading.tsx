import { PageSkeleton } from "@/components/PageSkeleton";
import { getMessages } from "@/i18n/server";

export default async function Loading() {
	const { m } = await getMessages();
	return <PageSkeleton className="guess-page" label={m.loading} />;
}
