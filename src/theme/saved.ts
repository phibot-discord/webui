import { readLocal } from "@/lib/local-store";
import { isTheme, THEME_KEY, type Theme, themeFromCookie } from "./config";

export function savedTheme(): Theme | null {
	const stored = readLocal(THEME_KEY);
	return isTheme(stored) ? stored : themeFromCookie(document.cookie);
}
