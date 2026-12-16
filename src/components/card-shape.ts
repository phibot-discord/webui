import type { CardStyle } from "@/phi/lib/card-styles";

export type CardSize = [width: number, height: number];

export function defaultCardSize(kind: string, style: CardStyle): CardSize {
	if (kind === "info") {
		if (style === "table") return [2400, 2598];
		if (style === "portrait") return [1440, 4886];
		return [2400, 3304];
	}
	if (kind === "song") return [1600, 3142];
	if (kind === "hisb30")
		return style === "classic" ? [1600, 962] : [1600, 2000];
	if (style === "table") return [2400, 6950];
	if (style === "portrait") return [1280, 11786];
	return [2400, 4410];
}
