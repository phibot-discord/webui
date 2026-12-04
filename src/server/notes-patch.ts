import { cardStyles, isStyledKind } from "@/phi/lib/card-styles";
import {
	isB30AvgColor,
	isB30AvgKind,
	isRankBandShow,
	isRankScope,
	type NotesPatch,
} from "@/phi/lib/notes";

export type NotesReply = { ok: true } & { [K in keyof NotesPatch]?: unknown };

const BAD = { error: "bad_request" } as const;

export function parseNotesPatch(
	body: unknown,
	knownBackground: (id: string) => string | undefined,
): { patch: NotesPatch; reply: NotesReply } | { error: "bad_request" } {
	if (typeof body !== "object" || body === null) return BAD;
	const b = body as Record<string, unknown>;
	if (
		(b.b30AvgKind !== undefined && !isB30AvgKind(b.b30AvgKind)) ||
		(b.b30AvgColor !== undefined && !isB30AvgColor(b.b30AvgColor)) ||
		(b.rankScope !== undefined && !isRankScope(b.rankScope)) ||
		(b.rankBandShow !== undefined && !isRankBandShow(b.rankBandShow))
	) {
		return BAD;
	}
	const patch: NotesPatch = {};
	if (typeof b.showTagAnalysis === "boolean") {
		patch.showTagAnalysis = b.showTagAnalysis;
	}
	if (typeof b.showB30Analysis === "boolean") {
		patch.showB30Analysis = b.showB30Analysis;
	}
	if (typeof b.showRecordStats === "boolean") {
		patch.showRecordStats = b.showRecordStats;
	}
	if (typeof b.stddevExcludeP3 === "boolean") {
		patch.stddevExcludeP3 = b.stddevExcludeP3;
	}
	if (typeof b.cardBackground === "string") {
		if (b.cardBackground === "") patch.cardBackground = "";
		else {
			const id = knownBackground(b.cardBackground);
			if (!id) return BAD;
			patch.cardBackground = id;
		}
	}
	if (b.cardStyle !== undefined) {
		const pick = b.cardStyle as { kind?: unknown; style?: unknown } | null;
		const kind = typeof pick?.kind === "string" ? pick.kind : "";
		const style = typeof pick?.style === "string" ? pick.style : "";
		const valid = cardStyles(kind);
		const match = valid?.find((s) => s === style);
		if (!isStyledKind(kind) || match === undefined) return BAD;
		patch.cardStyle = { kind, style: match };
	}
	if (typeof b.allowApiUsage === "boolean") {
		patch.allowApiUsage = b.allowApiUsage;
	}
	if (isB30AvgKind(b.b30AvgKind)) {
		patch.b30AvgKind = b.b30AvgKind;
		if (b.b30AvgKind !== "none" && patch.allowApiUsage === undefined) {
			patch.allowApiUsage = true;
		}
	}
	if (isB30AvgColor(b.b30AvgColor)) patch.b30AvgColor = b.b30AvgColor;
	if (isRankScope(b.rankScope)) patch.rankScope = b.rankScope;
	if (isRankBandShow(b.rankBandShow)) patch.rankBandShow = b.rankBandShow;
	if (typeof b.peerWait === "boolean") patch.peerWait = b.peerWait;
	if (Object.keys(patch).length === 0) return BAD;
	return { patch, reply: { ok: true, ...patch } };
}
