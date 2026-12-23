/*
 * Themes as pairs: a family is one row, its light theme beside its dark one. A theme file may name its
 * family; one that does not is placed by its own name with the closing "Light" or "Dark" taken off, so
 * two themes a player calls "Moss Light" and "Moss Dark" pair up on their own.
 */
import type { CustomTheme } from './customThemes';
import { BUNDLED_THEMES } from './presetThemes';
import { THEME_KIND, themeKindOf } from './theme-choice';

export interface ThemePair {
	family: string;
	light: CustomTheme | null;
	dark: CustomTheme | null;
}

const KIND_WORD_AT_END = /[\s-]+(light|dark)$/i;

export function familyOf(theme: CustomTheme): string {
	// a shipped theme's file seeded without a family still knows it, unless the player renamed it
	const shipped = BUNDLED_THEMES.find(({ id, name }) => id === theme.id && name === theme.name);
	return theme.family || shipped?.family || theme.name.replace(KIND_WORD_AT_END, '');
}

/** One row per family, by name; a family with two themes of one kind takes a second row, so no theme
 *  is ever left off the table. */
export function themePairs(themes: readonly CustomTheme[]): ThemePair[] {
	const families = new Map<string, CustomTheme[]>();
	for (const theme of themes) {
		const key = familyOf(theme).toLowerCase();
		families.set(key, [...(families.get(key) ?? []), theme]);
	}
	return [...families.values()]
		.flatMap((members) => {
			const ofKind = (kind: string) =>
				members.filter((theme) => themeKindOf(theme.id, themes) === kind);
			const light = ofKind(THEME_KIND.light);
			const dark = ofKind(THEME_KIND.dark);
			return Array.from({ length: Math.max(light.length, dark.length) }, (_, at) => {
				const pair = { light: light[at] ?? null, dark: dark[at] ?? null };
				const named = pair.dark ?? pair.light;
				return { family: named ? familyOf(named) : '', ...pair };
			});
		})
		.sort((a, b) => a.family.localeCompare(b.family));
}
