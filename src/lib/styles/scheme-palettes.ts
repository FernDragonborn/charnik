/*
 * The published schemes the bundled palettes are made from, as their sources publish them — values
 * copied, never retyped from memory — and the one mapping (`theme-mapping.ts`) turns each into
 * Charnik's tokens.
 *
 * Sources and licences:
 * - base16 schemes: github.com/tinted-theming/schemes (branch spec-0.11, base16/), MIT, © 2022 Tinted
 *   Theming. Default Dark and Light by Chris Kempson; Gruvbox by Dawid Kurek after morhetz/gruvbox; Dracula by
 *   clach04 after draculatheme.com (MIT); Catppuccin Mocha and Latte by github.com/catppuccin (MIT).
 * - terminal schemes: github.com/mbadolato/iTerm2-Color-Schemes (ghostty/), MIT, © 2011 to present
 *   Mark Badolato; each theme's copyright stays with its author. Brogrammer, Ciapre, Fun Forrest,
 *   JetBrains Darcula, Sea Shells.
 * - Base2Tone Desert Dark and Light: github.com/atelierbram/Base2Tone-iterm2 (ColorPresets/), by
 *   Bram de Haan; Base2Tone is MIT.
 */
import type { Base16, TerminalScheme } from './theme-mapping';

export const DEFAULT_DARK: Base16 = {
	base00: '#181818',
	base01: '#282828',
	base02: '#383838',
	base03: '#585858',
	base04: '#b8b8b8',
	base05: '#d8d8d8',
	base06: '#e8e8e8',
	base07: '#f8f8f8',
	base08: '#ab4642',
	base09: '#dc9656',
	base0A: '#f7ca88',
	base0B: '#a1b56c',
	base0C: '#86c1b9',
	base0D: '#7cafc2',
	base0E: '#ba8baf',
	base0F: '#a16946',
};

export const DEFAULT_LIGHT: Base16 = {
	base00: '#f8f8f8',
	base01: '#e8e8e8',
	base02: '#d8d8d8',
	base03: '#b8b8b8',
	base04: '#585858',
	base05: '#383838',
	base06: '#282828',
	base07: '#181818',
	base08: '#ab4642',
	base09: '#dc9656',
	base0A: '#f7ca88',
	base0B: '#a1b56c',
	base0C: '#86c1b9',
	base0D: '#7cafc2',
	base0E: '#ba8baf',
	base0F: '#a16946',
};

export const GRUVBOX_DARK_MEDIUM: Base16 = {
	base00: '#282828',
	base01: '#3c3836',
	base02: '#504945',
	base03: '#665c54',
	base04: '#bdae93',
	base05: '#d5c4a1',
	base06: '#ebdbb2',
	base07: '#fbf1c7',
	base08: '#fb4934',
	base09: '#fe8019',
	base0A: '#fabd2f',
	base0B: '#b8bb26',
	base0C: '#8ec07c',
	base0D: '#83a598',
	base0E: '#d3869b',
	base0F: '#d65d0e',
};

export const GRUVBOX_LIGHT_MEDIUM: Base16 = {
	base00: '#fbf1c7',
	base01: '#ebdbb2',
	base02: '#d5c4a1',
	base03: '#bdae93',
	base04: '#665c54',
	base05: '#504945',
	base06: '#3c3836',
	base07: '#282828',
	base08: '#9d0006',
	base09: '#af3a03',
	base0A: '#b57614',
	base0B: '#79740e',
	base0C: '#427b58',
	base0D: '#076678',
	base0E: '#8f3f71',
	base0F: '#d65d0e',
};

export const BROGRAMMER: TerminalScheme = {
	background: '#131313',
	foreground: '#d6dbe5',
	brightBlack: '#d6dbe5',
	red: '#f81118',
	green: '#2dc55e',
	yellow: '#ecba0f',
	blue: '#2a84d2',
	purple: '#4e5ab7',
	cyan: '#1081d6',
};

export const CIAPRE: TerminalScheme = {
	background: '#191c27',
	foreground: '#aea47a',
	brightBlack: '#555555',
	red: '#8e0d16',
	green: '#48513b',
	yellow: '#cc8b3f',
	blue: '#576d8c',
	purple: '#724d7c',
	cyan: '#5c4f4b',
};

export const FUN_FORREST: TerminalScheme = {
	background: '#251200',
	foreground: '#dec165',
	brightBlack: '#7f6a55',
	red: '#d6262b',
	green: '#919c00',
	yellow: '#be8a13',
	blue: '#4699a3',
	purple: '#8d4331',
	cyan: '#da8213',
};

export const JETBRAINS_DARCULA: TerminalScheme = {
	background: '#202020',
	foreground: '#adadad',
	brightBlack: '#555555',
	red: '#fa5355',
	green: '#126e00',
	yellow: '#c2c300',
	blue: '#4581eb',
	purple: '#fa54ff',
	cyan: '#33c2c1',
};

export const SEA_SHELLS: TerminalScheme = {
	background: '#09141b',
	foreground: '#deb88d',
	brightBlack: '#434b53',
	red: '#d15123',
	green: '#027c9b',
	yellow: '#fca02f',
	blue: '#1e4950',
	purple: '#68d4f1',
	cyan: '#50a3b5',
};

export const BASE2TONE_DESERT_DARK: TerminalScheme = {
	background: '#292724',
	foreground: '#ada594',
	brightBlack: '#7e7767',
	red: '#816f4b',
	green: '#ec9255',
	yellow: '#ffb380',
	blue: '#957e50',
	purple: '#ec9255',
	cyan: '#ac8e53',
};

export const BASE2TONE_DESERT_LIGHT: TerminalScheme = {
	background: '#fbfaf9',
	foreground: '#615c51',
	brightBlack: '#7e7767',
	red: '#816f4b',
	green: '#ec9255',
	yellow: '#ffb380',
	blue: '#957e50',
	purple: '#dd7c3c',
	cyan: '#ac8e53',
};

export const DRACULA: Base16 = {
	base00: '#282a36',
	base01: '#21222c',
	base02: '#44475a',
	base03: '#6272a4',
	base04: '#9ea8c7',
	base05: '#f8f8f2',
	base06: '#f8f8f2',
	base07: '#ffffff',
	base08: '#ff5555',
	base09: '#ffb86c',
	base0A: '#f1fa8c',
	base0B: '#50fa7b',
	base0C: '#8be9fd',
	base0D: '#bd93f9',
	base0E: '#ff79c6',
	base0F: '#993333',
};

export const CATPPUCCIN_MOCHA: Base16 = {
	base00: '#1e1e2e',
	base01: '#181825',
	base02: '#313244',
	base03: '#45475a',
	base04: '#585b70',
	base05: '#cdd6f4',
	base06: '#f5e0dc',
	base07: '#b4befe',
	base08: '#f38ba8',
	base09: '#fab387',
	base0A: '#f9e2af',
	base0B: '#a6e3a1',
	base0C: '#94e2d5',
	base0D: '#89b4fa',
	base0E: '#cba6f7',
	base0F: '#f2cdcd',
};

export const CATPPUCCIN_LATTE: Base16 = {
	base00: '#eff1f5',
	base01: '#e6e9ef',
	base02: '#ccd0da',
	base03: '#bcc0cc',
	base04: '#acb0be',
	base05: '#4c4f69',
	base06: '#dc8a78',
	base07: '#7287fd',
	base08: '#d20f39',
	base09: '#fe640b',
	base0A: '#df8e1d',
	base0B: '#40a02b',
	base0C: '#179299',
	base0D: '#1e66f5',
	base0E: '#8839ef',
	base0F: '#dd7878',
};
