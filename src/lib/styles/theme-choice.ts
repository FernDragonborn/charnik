/*
 * Which theme is on screen: the player picks a light theme and a dark theme separately, and a mode
 * chooses between the two — the system's preference (the default), or Light or Dark outright. The
 * system answers through `prefers-color-scheme`; WebKitGTK reports the GTK preference through it too.
 * Pure: the reactive half is `theme-on-screen.svelte.ts`.
 */
import type { CustomTheme } from './customThemes';

/** A theme's kind. An open enum on the theme file: a later kind (high contrast) is a third case. */
export const THEME_KIND = { light: 'light', dark: 'dark' } as const;
export type ThemeKind = (typeof THEME_KIND)[keyof typeof THEME_KIND];

export const THEME_MODE = { system: 'system', light: 'light', dark: 'dark' } as const;
export type ThemeMode = (typeof THEME_MODE)[keyof typeof THEME_MODE];
export const THEME_MODES: readonly ThemeMode[] = Object.values(THEME_MODE);

/** The two themes `tokens.css` draws; their ids are their kinds. */
export const BUILT_IN_THEME: Readonly<Record<ThemeKind, string>> = {
	light: THEME_KIND.light,
	dark: THEME_KIND.dark,
};

export const SYSTEM_PREFERS_DARK = '(prefers-color-scheme: dark)';

export interface ThemeChoice {
	themeMode: ThemeMode;
	lightTheme: string;
	darkTheme: string;
}

export const DEFAULT_THEME_CHOICE: ThemeChoice = {
	themeMode: THEME_MODE.system,
	lightTheme: BUILT_IN_THEME.light,
	darkTheme: BUILT_IN_THEME.dark,
};

const isThemeKind = (value: unknown): value is ThemeKind =>
	value === THEME_KIND.light || value === THEME_KIND.dark;

/** WCAG relative luminance of a `#rrggbb`, or null for any other spelling. */
function luminanceOf(colour: string | undefined): number | null {
	const hex = /^#([0-9a-f]{6})$/i.exec(colour?.trim() ?? '')?.[1];
	if (!hex) return null;
	const channel = (at: number): number => {
		const c = parseInt(hex.slice(at, at + 2), 16) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

/** A theme's kind: what it declares, else what its page colour reads as — a theme written before
 *  kinds existed, or by hand, still lands on the right side — else dark, the base every custom
 *  theme's tokens override. */
export function themeKindOf(id: string, themes: readonly CustomTheme[]): ThemeKind {
	if (isThemeKind(id)) return id;
	const theme = themes.find((candidate) => candidate.id === id);
	if (!theme) return THEME_KIND.dark;
	if (isThemeKind(theme.kind)) return theme.kind;
	const luminance = luminanceOf(theme.tokens['color-bg']);
	return luminance !== null && luminance > 0.4 ? THEME_KIND.light : THEME_KIND.dark;
}

export const shownKind = (mode: ThemeMode, systemPrefersDark: boolean): ThemeKind =>
	mode === THEME_MODE.system ? (systemPrefersDark ? THEME_KIND.dark : THEME_KIND.light) : mode;

export const shownTheme = (choice: ThemeChoice, systemPrefersDark: boolean): string =>
	shownKind(choice.themeMode, systemPrefersDark) === THEME_KIND.light
		? choice.lightTheme
		: choice.darkTheme;

const pickOf = (choice: ThemeChoice): ThemeChoice => ({
	themeMode: choice.themeMode,
	lightTheme: choice.lightTheme,
	darkTheme: choice.darkTheme,
});

/** The topbar's moon/sun: show the OTHER pick, which makes the mode explicit. */
export function choiceAfterToggle(choice: ThemeChoice, systemPrefersDark: boolean): ThemeChoice {
	const shown = shownKind(choice.themeMode, systemPrefersDark);
	return {
		...pickOf(choice),
		themeMode: shown === THEME_KIND.dark ? THEME_MODE.light : THEME_MODE.dark,
	};
}

/** Activating a theme makes it its kind's pick and puts it on screen — leaving System alone when the
 *  system already shows that kind. */
export function choiceWithPick(
	choice: ThemeChoice,
	id: string,
	themes: readonly CustomTheme[],
	systemPrefersDark: boolean,
): ThemeChoice {
	const kind = themeKindOf(id, themes);
	const keepsSystem =
		choice.themeMode === THEME_MODE.system &&
		shownKind(THEME_MODE.system, systemPrefersDark) === kind;
	return {
		...pickOf(choice),
		[kind === THEME_KIND.light ? 'lightTheme' : 'darkTheme']: id,
		themeMode: keepsSystem ? THEME_MODE.system : kind,
	};
}

/** Choosing a theme in the gallery. Under System a theme of the other kind becomes that kind's pick and
 *  waits for the system to turn: a pick for the daytime made at night does not end following the
 *  system. Under Light or Dark it goes on screen, as activating does. */
export function choiceWithGalleryPick(
	choice: ThemeChoice,
	id: string,
	themes: readonly CustomTheme[],
	systemPrefersDark: boolean,
): ThemeChoice {
	const picked = choiceWithPick(choice, id, themes, systemPrefersDark);
	return choice.themeMode === THEME_MODE.system
		? { ...picked, themeMode: THEME_MODE.system }
		: picked;
}

/** A deleted theme's pick falls back to the built-in of the same kind. */
export const choiceWithout = (choice: ThemeChoice, id: string): ThemeChoice => ({
	...pickOf(choice),
	lightTheme: choice.lightTheme === id ? BUILT_IN_THEME.light : choice.lightTheme,
	darkTheme: choice.darkTheme === id ? BUILT_IN_THEME.dark : choice.darkTheme,
});

/** A save from before the mode existed held one `theme`: it becomes the pick of its kind, with that
 *  mode, so a player who chose dark keeps dark. */
export function migrateThemeChoice(
	savedTheme: string | undefined,
	themes: readonly CustomTheme[],
): ThemeChoice {
	if (!savedTheme) return DEFAULT_THEME_CHOICE;
	const kind = themeKindOf(savedTheme, themes);
	return {
		...DEFAULT_THEME_CHOICE,
		[kind === THEME_KIND.light ? 'lightTheme' : 'darkTheme']: savedTheme,
		themeMode: kind,
	};
}
