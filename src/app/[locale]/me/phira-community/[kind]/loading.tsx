import { DeskSkeleton } from "@/components/DeskSkeleton";
import { PHIRA_COMMUNITY_KINDS } from "@/lib/phira-community";

export default function Loading() {
	return (
		<DeskSkeleton cardsOnly kinds={PHIRA_COMMUNITY_KINDS} game="community" />
	);
}
