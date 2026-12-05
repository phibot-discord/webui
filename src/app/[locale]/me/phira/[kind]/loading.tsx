import "@/app/styles/card-view.css";
import { DeskSkeleton } from "@/components/DeskSkeleton";

export default function Loading() {
	return <DeskSkeleton cardsOnly game="phira" />;
}
