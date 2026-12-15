import type { CardStyle } from "@/phi/lib/card-styles";

export type CardSize = [width: number, height: number];

export function defaultCardSize(kind: string, style: CardStyle): CardSize {
	if (kind === "info") {
		if (style === "table") return [2400, 2702];
		if (style === "portrait") return [1440, 5230];
		return [2400, 3220];
	}
	if (kind === "song") return [1600, 3058];
	if (kind === "hisb30")
		return style === "classic" ? [1600, 986] : [1600, 2000];
	if (style === "table") return [2400, 6868];
	if (style === "portrait") return [1280, 11966];
	return [2400, 4418];
}
