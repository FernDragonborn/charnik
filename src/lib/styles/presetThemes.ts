/*
 * Bundled themes — well-known community palettes shipped WITH the app as first-class selectable themes
 * beside the built-in dark/light, each made from its published scheme by the one mapping
 * (`theme-mapping.ts`); the sources and their licences are credited in `scheme-palettes.ts`. They are
 * seeded as theme files once, listed in Settings ▸ Themes, and cloned into an editable copy there.
 */
import type { CustomTheme } from './customThemes';
import { THEME_KIND } from './theme-choice';
import { bundledTheme } from './theme-mapping';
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

/** The schemes made through the one mapping (`theme-mapping.ts`), from their published values
 *  (`scheme-palettes.ts`, where each source and licence is credited). */
const MAPPED_THEMES: readonly CustomTheme[] = [
	bundledTheme('dracula', 'Dracula', THEME_KIND.dark, { base16: DRACULA }),
	bundledTheme('catppuccin-mocha', 'Catppuccin Mocha', THEME_KIND.dark, {
		base16: CATPPUCCIN_MOCHA,
	}),
	bundledTheme('catppuccin-latte', 'Catppuccin Latte', THEME_KIND.light, {
		base16: CATPPUCCIN_LATTE,
	}),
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
	bundledTheme('ciapre', 'Ciapre', THEME_KIND.dark, { terminal: CIAPRE }),
	bundledTheme('fun-forrest', 'Fun Forrest', THEME_KIND.dark, { terminal: FUN_FORREST }),
	bundledTheme('gruvbox-dark', 'Gruvbox Dark', THEME_KIND.dark, { base16: GRUVBOX_DARK_MEDIUM }),
	bundledTheme('gruvbox-light', 'Gruvbox Light', THEME_KIND.light, {
		base16: GRUVBOX_LIGHT_MEDIUM,
	}),
	bundledTheme('jetbrains-darcula', 'JetBrains Darcula', THEME_KIND.dark, {
		terminal: JETBRAINS_DARCULA,
	}),
	bundledTheme('sea-shells', 'Sea Shells', THEME_KIND.dark, { terminal: SEA_SHELLS }),
];

export const BUNDLED_THEMES: readonly CustomTheme[] = MAPPED_THEMES;
