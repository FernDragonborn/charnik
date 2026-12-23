/*
 * Bundled themes — well-known community palettes shipped WITH the app as first-class selectable themes
 * beside the built-in dark/light, each made from its published scheme by the one mapping
 * (`theme-mapping.ts`); the sources and their licences are credited in `scheme-palettes.ts`. They are
 * seeded as theme files once, listed in Settings ▸ Themes, and cloned into an editable copy there.
 */
import type { CustomTheme } from './customThemes';
import { THEME_KIND } from './theme-choice';
import { bundledTheme, lightOnNearWhite, lightOnTintedPaper } from './theme-mapping';
import {
	BASE2TONE_DESERT_DARK,
	CATPPUCCIN_LATTE,
	CATPPUCCIN_MOCHA,
	DRACULA,
	BASE2TONE_DESERT_LIGHT,
	BROGRAMMER,
	CIAPRE,
	DEFAULT_DARK,
	DEFAULT_LIGHT,
	FUN_FORREST,
	GRUVBOX_DARK_MEDIUM,
	GRUVBOX_LIGHT_MEDIUM,
	JETBRAINS_DARCULA,
	SEA_SHELLS,
} from './scheme-palettes';

/** The light counterparts drawn for the terminal schemes that publish none, one paper picked per
 *  scheme from rendered candidates (`theme-mapping.ts` ▸ `lightOnTintedPaper`, `lightOnNearWhite`). */
export const LIGHT_COUNTERPARTS = {
	BROGRAMMER_LIGHT: lightOnTintedPaper(BROGRAMMER),
	CIAPRE_LIGHT: lightOnNearWhite(CIAPRE),
	FUN_FORREST_LIGHT: lightOnTintedPaper(FUN_FORREST),
	JETBRAINS_DARCULA_LIGHT: lightOnNearWhite(JETBRAINS_DARCULA),
	SEA_SHELLS_LIGHT: lightOnTintedPaper(SEA_SHELLS),
} as const;

/** The schemes made through the one mapping (`theme-mapping.ts`), from their published values
 *  (`scheme-palettes.ts`, where each source and licence is credited). */
const MAPPED_THEMES: readonly CustomTheme[] = [
	bundledTheme('dracula', 'Dracula', THEME_KIND.dark, { base16: DRACULA }),
	{
		...bundledTheme('catppuccin-mocha', 'Catppuccin Mocha', THEME_KIND.dark, {
			base16: CATPPUCCIN_MOCHA,
		}),
		family: 'Catppuccin',
	},
	{
		...bundledTheme('catppuccin-latte', 'Catppuccin Latte', THEME_KIND.light, {
			base16: CATPPUCCIN_LATTE,
		}),
		family: 'Catppuccin',
	},
	bundledTheme('base16-default-dark', 'Base16 Default Dark', THEME_KIND.dark, {
		base16: DEFAULT_DARK,
	}),
	bundledTheme('base16-default-light', 'Base16 Default Light', THEME_KIND.light, {
		base16: DEFAULT_LIGHT,
	}),
	bundledTheme('base2tone-desert-dark', 'Base2Tone Desert Dark', THEME_KIND.dark, {
		terminal: BASE2TONE_DESERT_DARK,
	}),
	bundledTheme('base2tone-desert-light', 'Base2Tone Desert Light', THEME_KIND.light, {
		terminal: BASE2TONE_DESERT_LIGHT,
	}),
	bundledTheme('brogrammer', 'Brogrammer', THEME_KIND.dark, { terminal: BROGRAMMER }),
	bundledTheme('brogrammer-light', 'Brogrammer Light', THEME_KIND.light, {
		terminal: LIGHT_COUNTERPARTS.BROGRAMMER_LIGHT,
	}),
	bundledTheme('ciapre', 'Ciapre', THEME_KIND.dark, { terminal: CIAPRE }),
	bundledTheme('ciapre-light', 'Ciapre Light', THEME_KIND.light, {
		terminal: LIGHT_COUNTERPARTS.CIAPRE_LIGHT,
	}),
	bundledTheme('fun-forrest', 'Fun Forrest', THEME_KIND.dark, { terminal: FUN_FORREST }),
	bundledTheme('fun-forrest-light', 'Fun Forrest Light', THEME_KIND.light, {
		terminal: LIGHT_COUNTERPARTS.FUN_FORREST_LIGHT,
	}),
	bundledTheme('gruvbox-dark', 'Gruvbox Dark', THEME_KIND.dark, { base16: GRUVBOX_DARK_MEDIUM }),
	bundledTheme('gruvbox-light', 'Gruvbox Light', THEME_KIND.light, {
		base16: GRUVBOX_LIGHT_MEDIUM,
	}),
	bundledTheme('jetbrains-darcula', 'JetBrains Darcula', THEME_KIND.dark, {
		terminal: JETBRAINS_DARCULA,
	}),
	bundledTheme('jetbrains-darcula-light', 'JetBrains Darcula Light', THEME_KIND.light, {
		terminal: LIGHT_COUNTERPARTS.JETBRAINS_DARCULA_LIGHT,
	}),
	bundledTheme('sea-shells', 'Sea Shells', THEME_KIND.dark, { terminal: SEA_SHELLS }),
	bundledTheme('sea-shells-light', 'Sea Shells Light', THEME_KIND.light, {
		terminal: LIGHT_COUNTERPARTS.SEA_SHELLS_LIGHT,
	}),
];

/** Charnik's own palettes, drawn as tokens rather than made from a published scheme, so no mapping
 *  stands between them and the screen; a strong edge is lifted to the 3:1 line like a mapped one. */
const CHARNIK_THEMES: readonly CustomTheme[] = [
	{
		id: 'ink-and-parchment-dark',
		name: 'Ink and Parchment Dark',
		kind: THEME_KIND.dark,
		tokens: {
			'color-bg': '#12100e',
			'color-surface': '#1a1714',
			'color-surface-2': '#23201c',
			'color-border': '#2e2a25',
			'color-border-strong': '#6e6a65',
			'color-text': '#ece6dc',
			'color-text-muted': '#9d9386',
			'color-accent': '#c8323f',
			'color-accent-text': '#ffffff',
			'color-accent-bright': '#f07a7f',
			'color-accent-deep': '#a82633',
			'color-accent-soft': '#2a1517',
			'color-resource': '#d4ab55',
			'color-resource-soft': '#2b2416',
			'color-good': '#4cb8a0',
			'color-good-soft': '#13302a',
			'color-good-line': '#2d4a42',
			'color-resource-line': '#5c4d2a',
			'color-warning-text': '#1a1400',
			'color-success': '#4caf74',
			'color-warning': '#e3a84f',
			'color-danger': '#e86b60',
			'color-danger-soft': '#2d1614',
		},
	},
	{
		id: 'ink-and-parchment-light',
		name: 'Ink and Parchment Light',
		kind: THEME_KIND.light,
		tokens: {
			'color-bg': '#efe9dc',
			'color-surface': '#fbf8f1',
			'color-surface-2': '#f4eee2',
			'color-border': '#ddd4c2',
			'color-border-strong': '#8b8373',
			'color-text': '#221c15',
			'color-text-muted': '#64594b',
			'color-accent': '#a3202f',
			'color-accent-text': '#ffffff',
			'color-accent-bright': '#a3202f',
			'color-accent-deep': '#a3202f',
			'color-accent-soft': '#f3dcdc',
			'color-resource': '#75500f',
			'color-resource-soft': '#efe2c4',
			'color-good': '#136a59',
			'color-good-soft': '#d6ebe3',
			'color-good-line': '#a3cfc3',
			'color-resource-line': '#c9b27f',
			'color-warning-text': '#ffffff',
			'color-success': '#2a7348',
			'color-warning': '#75500f',
			'color-danger': '#9e2a20',
			'color-danger-soft': '#f5dcd6',
		},
	},
	{
		id: 'slate-and-paper-dark',
		name: 'Slate and Paper Dark',
		kind: THEME_KIND.dark,
		tokens: {
			'color-bg': '#0c0e12',
			'color-surface': '#151820',
			'color-surface-2': '#1d212b',
			'color-border': '#2a2f3b',
			'color-border-strong': '#666c77',
			'color-text': '#eef0f4',
			'color-text-muted': '#969eac',
			'color-accent': '#d63447',
			'color-accent-text': '#ffffff',
			'color-accent-bright': '#f47c88',
			'color-accent-deep': '#b8293b',
			'color-accent-soft': '#2a1419',
			'color-resource': '#d6b05a',
			'color-resource-soft': '#2a2416',
			'color-good': '#45c2b0',
			'color-good-soft': '#10302c',
			'color-good-line': '#2a4b46',
			'color-resource-line': '#5d5030',
			'color-warning-text': '#1a1400',
			'color-success': '#47b276',
			'color-warning': '#e8ad55',
			'color-danger': '#ec6d64',
			'color-danger-soft': '#2c1614',
		},
	},
	{
		id: 'slate-and-paper-light',
		name: 'Slate and Paper Light',
		kind: THEME_KIND.light,
		tokens: {
			'color-bg': '#f5f6f8',
			'color-surface': '#ffffff',
			'color-surface-2': '#f0f2f5',
			'color-border': '#dde1e7',
			'color-border-strong': '#84888e',
			'color-text': '#161a20',
			'color-text-muted': '#566170',
			'color-accent': '#b42338',
			'color-accent-text': '#ffffff',
			'color-accent-bright': '#b42338',
			'color-accent-deep': '#b42338',
			'color-accent-soft': '#fae1e5',
			'color-resource': '#7a520f',
			'color-resource-soft': '#f4e8cc',
			'color-good': '#0f6e5e',
			'color-good-soft': '#dbf0eb',
			'color-good-line': '#a5d4ca',
			'color-resource-line': '#ccb685',
			'color-warning-text': '#ffffff',
			'color-success': '#267a4a',
			'color-warning': '#7a520f',
			'color-danger': '#a8281f',
			'color-danger-soft': '#fbe0dc',
		},
	},
	{
		id: 'verdigris-and-stone-dark',
		name: 'Verdigris and Stone Dark',
		kind: THEME_KIND.dark,
		tokens: {
			'color-bg': '#0e1211',
			'color-surface': '#151b19',
			'color-surface-2': '#1c2421',
			'color-border': '#27312d',
			'color-border-strong': '#68726e',
			'color-text': '#e4ebe7',
			'color-text-muted': '#8d9d96',
			'color-accent': '#c4452f',
			'color-accent-text': '#ffffff',
			'color-accent-bright': '#f0846f',
			'color-accent-deep': '#a63a27',
			'color-accent-soft': '#2a1713',
			'color-resource': '#d2ad57',
			'color-resource-soft': '#29251a',
			'color-good': '#5cc0a0',
			'color-good-soft': '#12302a',
			'color-good-line': '#2b4a42',
			'color-resource-line': '#5a4e2c',
			'color-warning-text': '#1a1400',
			'color-success': '#4fb07a',
			'color-warning': '#e2a84f',
			'color-danger': '#e86a5e',
			'color-danger-soft': '#2c1613',
		},
	},
	{
		id: 'verdigris-and-stone-light',
		name: 'Verdigris and Stone Light',
		kind: THEME_KIND.light,
		tokens: {
			'color-bg': '#e9ece9',
			'color-surface': '#f8faf8',
			'color-surface-2': '#eff2ef',
			'color-border': '#d3d9d4',
			'color-border-strong': '#828883',
			'color-text': '#1a201d',
			'color-text-muted': '#525f58',
			'color-accent': '#a6372a',
			'color-accent-text': '#ffffff',
			'color-accent-bright': '#a6372a',
			'color-accent-deep': '#a6372a',
			'color-accent-soft': '#f4dfda',
			'color-resource': '#72500f',
			'color-resource-soft': '#ece2c8',
			'color-good': '#126a58',
			'color-good-soft': '#d6ece5',
			'color-good-line': '#a0cdc1',
			'color-resource-line': '#c4b07e',
			'color-warning-text': '#ffffff',
			'color-success': '#27714a',
			'color-warning': '#72500f',
			'color-danger': '#9c2a20',
			'color-danger-soft': '#f5ddd8',
		},
	},
];

export const BUNDLED_THEMES: readonly CustomTheme[] = [...CHARNIK_THEMES, ...MAPPED_THEMES];
