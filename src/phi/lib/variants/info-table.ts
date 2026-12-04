import { infoView } from "./info-common";
import type { CardVariant } from "./types";

export const variant: CardVariant = {
	tpl: "info-table",
	width: 1200,
	prepare: (data, ctx) => ({
		...data,
		iv: infoView(data, ctx.locale, {
			nameW: 560,
			nameMax: 40,
			nameMin: 20,
			introW: 1064,
			introMaxLines: 2,
			introMax: 18,
			introMin: 14,
			rks: { w: data.phira === true ? 516 : 326, h: 120 },
			data: { w: 326, h: 120 },
			acc: { w: data.phira === true ? 516 : 326, h: 120 },
		}),
	}),
};
