import { describe, expect, it } from 'vitest';
import type { CustomTheme } from './customThemes';
import { BUNDLED_THEMES } from './presetThemes';
import { familyOf, themePairs } from './theme-families';

const theme = (id: string, name: string, kind: string, family?: string): CustomTheme => ({
	id,
	name,
	kind,
	tokens: {},
	...(family ? { family } : {}),
});
const said = (themes: CustomTheme[]) =>
	themePairs(themes).map(({ family, light, dark }) => [family, light?.id, dark?.id]);

describe('themes as pairs', () => {
	it('pairs two themes by their name, and by a family that is said', () => {
		expect(
			said([
				theme('moss-dark', 'Moss Dark', 'dark'),
				theme('moss-light', 'Moss Light', 'light'),
				theme('dusk', 'Dusk', 'dark', 'Sky'),
				theme('dawn', 'Dawn', 'light', 'Sky'),
			]),
		).toEqual([
			['Moss', 'moss-light', 'moss-dark'],
			['Sky', 'dawn', 'dusk'],
		]);
	});

	it('gives a second theme of one kind a row of its own', () => {
		expect(
			said([
				theme('a', 'Moss Dark', 'dark'),
				theme('b', 'Moss Dark', 'dark'),
				theme('c', 'Moss Light', 'light'),
			]),
		).toEqual([
			['Moss', 'c', 'a'],
			['Moss', undefined, 'b'],
		]);
	});

	it('pairs every shipped theme but Dracula, from a file that says no family too', () => {
		const bare = BUNDLED_THEMES.map(({ id, name, kind, tokens }) => ({
			id,
			name,
			tokens,
			...(kind ? { kind } : {}),
		}));
		for (const themes of [BUNDLED_THEMES, bare])
			expect(
				themePairs(themes)
					.filter(({ light, dark }) => !light || !dark)
					.map(({ family }) => family),
			).toEqual(['Dracula']);
	});

	it('stops calling a renamed shipped theme by its old family', () => {
		expect(familyOf(theme('catppuccin-mocha', 'Coffee', 'dark'))).toBe('Coffee');
	});
});
