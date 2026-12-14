import { cardCopy, type PhiLocale } from "@/phi/lib/card-i18n";
import { saveSourceOf } from "@/phi/lib/cloud-sync";
import type { Save } from "@/phi/lib/save";

export function cardBadge(
	token: string,
	save: Pick<Save, "handEntered">,
	locale: PhiLocale,
): string | undefined {
	const parts: string[] = [];
	if (saveSourceOf(token) === "phibot") parts.push("PhiBot Save");
	if (save.handEntered) parts.push(cardCopy(locale).manualEdited);
	return parts.length ? parts.join(" · ") : undefined;
}

export function communityBadge(handEntered: boolean, locale: PhiLocale) {
	return handEntered ? `Suonasi · ${cardCopy(locale).manualEdited}` : "Suonasi";
}
