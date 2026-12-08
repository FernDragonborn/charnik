import { describe, expect, it } from 'vitest';
import { BUNDLED_THEMES, LIGHT_COUNTERPARTS } from './presetThemes';
import {
	CONTROL_CONTRAST,
	contrast,
	derive,
	rolesFromBase16,
	rolesFromTerminal,
	TEXT_CONTRAST,
} from './theme-mapping';
import * as SCHEMES from './scheme-palettes';
import { THEME_KIND, themeKindOf } from './theme-choice';

/** Text roles against every surface they sit on, and a fill against the text on it. */
const TEXT_ON_SURFACES = [
	'color-text',
	'color-text-muted',
	'color-accent-bright',
	'color-resource',
	'color-good',
	'color-success',
	'color-warning',
	'color-danger',
];
const SURFACES = ['color-bg', 'color-surface', 'color-surface-2'];

describe.each(BUNDLED_THEMES.map((theme) => [theme.name, theme] as const))(
	'the bundled theme %s',
	(_name, theme) => {
		const token = (name: string): string => {
			const value = theme.tokens[name];
			if (!value) throw new Error(`${theme.id} has no ${name}`);
			return value;
		};

		it('declares a kind its page colour agrees with', () => {
			expect(theme.kind).toBeDefined();
			expect(
				themeKindOf(theme.id, [{ id: theme.id, name: theme.name, tokens: theme.tokens }]),
			).toBe(theme.kind);
		});

		it.each(TEXT_ON_SURFACES)('reads %s at WCAG AA on every surface', (text) => {
			for (const surface of SURFACES)
				expect(
					contrast(token(text), token(surface)),
					`${text} on ${surface}`,
				).toBeGreaterThanOrEqual(TEXT_CONTRAST);
		});

		it('draws a control edge at 3:1 and the text on a filled button at AA', () => {
			expect(contrast(token('color-border-strong'), token('color-surface'))).toBeGreaterThanOrEqual(
				CONTROL_CONTRAST,
			);
			expect(
				contrast(token('color-accent-text'), token('color-accent-deep')),
			).toBeGreaterThanOrEqual(TEXT_CONTRAST);
			expect(contrast(token('color-warning-text'), token('color-warning'))).toBeGreaterThanOrEqual(
				TEXT_CONTRAST,
			);
		});
	},
);

describe('the mapping', () => {
	it('says every published colour it moved to reach its line', () => {
		const moved = Object.fromEntries(
			Object.entries({ ...SCHEMES, ...LIGHT_COUNTERPARTS }).map(([name, scheme]) => {
				const kind = /LIGHT|LATTE/.test(name) ? THEME_KIND.light : THEME_KIND.dark;
				const roles =
					'base00' in scheme ? rolesFromBase16(scheme, kind) : rolesFromTerminal(scheme, kind);
				return [
					name,
					derive(roles, kind).moves.map(
						(m) => `${m.token}: ${m.published} → ${m.shipped} (${m.against})`,
					),
				];
			}),
		);
		expect(moved).toMatchSnapshot();
	});
});
