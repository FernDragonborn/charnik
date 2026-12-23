import { describe, expect, it } from 'vitest';
import type { CustomTheme } from './customThemes';
import {
	choiceAfterToggle,
	choiceWithout,
	choiceWithGalleryPick,
	choiceWithPick,
	DEFAULT_THEME_CHOICE,
	migrateThemeChoice,
	shownTheme,
	THEME_KIND,
	THEME_MODE,
	themeKindOf,
} from './theme-choice';

const latte: CustomTheme = { id: 'latte', name: 'Latte', kind: 'light', tokens: {} };
const mocha: CustomTheme = { id: 'mocha', name: 'Mocha', kind: 'dark', tokens: {} };
const unkindedPale: CustomTheme = { id: 'pale', name: 'Pale', tokens: { 'color-bg': '#eff1f5' } };
const unkindedInk: CustomTheme = { id: 'ink', name: 'Ink', tokens: { 'color-bg': '#1e1e2e' } };
const themes = [latte, mocha, unkindedPale, unkindedInk];

describe('a theme kind', () => {
	it('is what the theme declares, else what its page colour reads as, else dark', () => {
		expect(themeKindOf('light', themes)).toBe(THEME_KIND.light);
		expect(themeKindOf('latte', themes)).toBe(THEME_KIND.light);
		expect(themeKindOf('mocha', themes)).toBe(THEME_KIND.dark);
		expect(themeKindOf('pale', themes)).toBe(THEME_KIND.light);
		expect(themeKindOf('ink', themes)).toBe(THEME_KIND.dark);
		expect(themeKindOf('gone', themes)).toBe(THEME_KIND.dark);
	});
});

describe('the theme on screen', () => {
	const picked = { themeMode: THEME_MODE.system, lightTheme: 'latte', darkTheme: 'mocha' };

	it('follows the system between the two picks, and a mode overrules it', () => {
		expect(shownTheme(picked, true)).toBe('mocha');
		expect(shownTheme(picked, false)).toBe('latte');
		expect(shownTheme({ ...picked, themeMode: THEME_MODE.light }, true)).toBe('latte');
	});

	it('switches to the other pick on the toggle, a custom one included', () => {
		const toggled = choiceAfterToggle(picked, true);
		expect(toggled.themeMode).toBe(THEME_MODE.light);
		expect(shownTheme(toggled, true)).toBe('latte');
		expect(shownTheme(choiceAfterToggle(toggled, true), true)).toBe('mocha');
	});

	it('takes an activated theme as its kind’s pick, keeping System when it already shows that kind', () => {
		const pickedLight = choiceWithPick(DEFAULT_THEME_CHOICE, 'latte', themes, false);
		expect(pickedLight).toEqual({ ...DEFAULT_THEME_CHOICE, lightTheme: 'latte' });
		const pickedAgainstSystem = choiceWithPick(DEFAULT_THEME_CHOICE, 'latte', themes, true);
		expect(pickedAgainstSystem.themeMode).toBe(THEME_MODE.light);
		expect(shownTheme(pickedAgainstSystem, true)).toBe('latte');
	});

	it('chosen in the gallery under System, the other kind’s theme waits and System stays', () => {
		const daytimePick = choiceWithGalleryPick(DEFAULT_THEME_CHOICE, 'latte', themes, true);
		expect(daytimePick).toEqual({ ...DEFAULT_THEME_CHOICE, lightTheme: 'latte' });
		const dark = { ...DEFAULT_THEME_CHOICE, themeMode: THEME_MODE.dark };
		expect(choiceWithGalleryPick(dark, 'latte', themes, true).themeMode).toBe(THEME_MODE.light);
	});

	it('falls back to the built-in of the same kind when a picked theme is deleted', () => {
		expect(choiceWithout(picked, 'latte')).toEqual({ ...picked, lightTheme: 'light' });
		expect(choiceWithout(picked, 'mocha')).toEqual({ ...picked, darkTheme: 'dark' });
	});
});

describe('a save from before the mode', () => {
	it('keeps its theme as the pick of its kind, in that mode', () => {
		expect(migrateThemeChoice(undefined, themes)).toEqual(DEFAULT_THEME_CHOICE);
		expect(migrateThemeChoice('dark', themes)).toEqual({
			...DEFAULT_THEME_CHOICE,
			themeMode: THEME_MODE.dark,
		});
		expect(migrateThemeChoice('light', themes).themeMode).toBe(THEME_MODE.light);
		expect(migrateThemeChoice('latte', themes)).toEqual({
			...DEFAULT_THEME_CHOICE,
			lightTheme: 'latte',
			themeMode: THEME_MODE.light,
		});
	});
});
