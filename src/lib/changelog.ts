import type { Bilingual } from "@/i18n/config";
import { readLocal, writeLocal } from "./local-store";

type ChangeItem = Bilingual & { href?: string };
export type ChangeSection = { heading: Bilingual; items: ChangeItem[] };
export type ChangeRelease = { date: string; sections: ChangeSection[] };
export type Changelog = { version: string; date: string };

export const CHANGELOG: Changelog = {
	version: "2026-12-10.1",
	date: "2026-12-10",
};

const STORAGE_KEY = "phi-notice:whats-new";
export const CHANGELOG_EVENT = "phi:whats-new";

export function shouldOpen(
	seen: string | null | undefined,
	version = CHANGELOG.version,
): boolean {
	return seen !== undefined && seen !== version;
}

export function readSeen(): string | null | undefined {
	return readLocal(STORAGE_KEY);
}

export function markSeen(version = CHANGELOG.version): void {
	writeLocal(STORAGE_KEY, version);
}
