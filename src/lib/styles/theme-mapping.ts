/*
 * The one mapping every bundled palette follows onto Charnik's semantic tokens (`internals/ui.md` ▸
 * A bundled palette). A scheme is published either as base16 — sixteen slots whose roles its spec
 * names (tinted-theming/home ▸ styling.md, MIT) — or as a terminal scheme: background, foreground and
 * the ANSI colours. A terminal scheme is read through the base16 spec's own Terminal column, using
 * only the slots every terminal scheme fills the same way: ANSI 1–6, 8 and the background and
 * foreground. Shades a scheme does not publish are mixed from the ones it does, and a colour that
 * misses its contrast line is moved toward white (dark) or black (light) until it reaches it — `derive` reports each move,
 * so a change to a published colour is never silent.
 */
import type { CustomTheme } from './customThemes';
import { THEME_KIND, type ThemeKind } from './theme-choice';

/** A base16 scheme: `base00`…`base0F`, as published. */
export type Base16 = Readonly<
	Record<
		`base0${'0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F'}`,
		string
	>
>;

/** A terminal scheme: the colours every terminal scheme publishes and this mapping reads. */
export interface TerminalScheme {
	background: string;
	foreground: string;
	red: string;
	green: string;
	yellow: string;
	blue: string;
	purple: string;
	cyan: string;
	brightBlack: string;
}

/** The roles the mapping reads, named for what Charnik does with them. */
interface Roles {
	background: string;
	raised: string;
	edge: string;
	strongEdge: string;
	text: string;
	mutedText: string;
	accent: string;
	resource: string;
	good: string;
	success: string;
	warning: string;
	danger: string;
}

// --- colour arithmetic over `#rrggbb` ---------------------------------------------------------
const channels = (hex: string): [number, number, number] => {
	const value = hex.replace('#', '');
	return [0, 2, 4].map((at) => parseInt(value.slice(at, at + 2), 16)) as [number, number, number];
};
const toHex = (rgb: readonly number[]): string =>
	`#${rgb
		.map((c) =>
			Math.round(Math.min(255, Math.max(0, c)))
				.toString(16)
				.padStart(2, '0'),
		)
		.join('')}`;
/** `amount` of `toward` mixed into `from`, in sRGB as CSS `color-mix(in srgb)` does. */
export const mix = (from: string, toward: string, amount: number): string => {
	const a = channels(from);
	const b = channels(toward);
	return toHex(a.map((c, i) => c + ((b[i] ?? c) - c) * amount));
};
const luminance = (hex: string): number => {
	const [r, g, b] = channels(hex).map((c) => {
		const s = c / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	}) as [number, number, number];
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG 2 contrast ratio. */
export const contrast = (a: string, b: string): number => {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
	return (hi + 0.05) / (lo + 0.05);
};

/** WCAG AA: text, and the edges of fields and controls. */
export const TEXT_CONTRAST = 4.5;
export const CONTROL_CONTRAST = 3;

/** One published colour the mapping had to move, and why. */
export interface ContrastMove {
	token: string;
	published: string;
	shipped: string;
	against: string;
}

export function rolesFromBase16(scheme: Base16, kind: ThemeKind): Roles {
	const light = kind === THEME_KIND.light;
	return {
		// a light scheme runs base00…07 light to dark (the spec): the page sits a step below its cards
		background: light ? scheme.base01 : scheme.base00,
		raised: light ? scheme.base00 : scheme.base01,
		edge: scheme.base02,
		strongEdge: scheme.base03,
		text: scheme.base05,
		mutedText: scheme.base04,
		accent: scheme.base0E,
		resource: scheme.base0A,
		good: scheme.base0C,
		success: scheme.base0B,
		warning: scheme.base09,
		danger: scheme.base08,
	};
}

export function rolesFromTerminal(scheme: TerminalScheme, kind: ThemeKind): Roles {
	const light = kind === THEME_KIND.light;
	const step = (amount: number): string => mix(scheme.background, scheme.foreground, amount);
	return {
		background: light ? step(0.06) : scheme.background,
		raised: light ? scheme.background : step(0.06),
		edge: step(0.14),
		strongEdge: scheme.brightBlack,
		text: scheme.foreground,
		mutedText: mix(scheme.foreground, scheme.brightBlack, 0.4),
		accent: scheme.purple,
		resource: scheme.yellow,
		good: scheme.cyan,
		success: scheme.green,
		// a terminal scheme publishes no orange: the yellow serves both, as the built-in light theme's do
		warning: scheme.yellow,
		danger: scheme.red,
	};
}

/** The tokens a role set becomes, with every colour brought up to its contrast line. */
export function derive(
	roles: Roles,
	kind: ThemeKind,
): { tokens: Record<string, string>; moves: ContrastMove[] } {
	const moves: ContrastMove[] = [];
	const surface2 = mix(roles.raised, roles.edge, 0.5);
	// toward white on a dark theme and black on a light one: a move keeps the colour's hue, where a
	// move toward the text's own grey would wash it out
	const away = kind === THEME_KIND.light ? '#000000' : '#ffffff';
	const surfaces = [roles.background, roles.raised, surface2];
	/** Move `colour` away from the surfaces until it clears `line` on every one of them. */
	const reach = (token: string, colour: string, line: number): string => {
		let shipped = colour;
		const worst = (): number => Math.min(...surfaces.map((s) => contrast(shipped, s)));
		for (let step = 1; worst() < line && step <= 20; step++) shipped = mix(colour, away, step / 20);
		if (shipped !== colour) moves.push({ token, published: colour, shipped, against: `${line}:1` });
		return shipped;
	};
	/** The text that reads best on a filled colour: the page's own ground, or white. */
	const onFill = (fill: string): string =>
		contrast(roles.background, fill) >= contrast('#ffffff', fill) ? roles.background : '#ffffff';
	const soft = (colour: string): string =>
		mix(roles.raised, colour, kind === THEME_KIND.light ? 0.16 : 0.14);
	const line = (colour: string): string => mix(roles.raised, colour, 0.4);

	const accent = reach('color-accent-bright', roles.accent, TEXT_CONTRAST);
	const warning = reach('color-warning', roles.warning, TEXT_CONTRAST);
	/** A filled colour moved the same way until the better of its two inks reads on it. */
	const fill = (token: string, colour: string): string => {
		let shipped = colour;
		const best = (): number => contrast(onFill(shipped), shipped);
		for (let step = 1; best() < TEXT_CONTRAST && step <= 20; step++)
			shipped = mix(colour, away, step / 20);
		if (shipped !== colour)
			moves.push({
				token,
				published: colour,
				shipped,
				against: `${TEXT_CONTRAST}:1 under its text`,
			});
		return shipped;
	};
	const accentFill = fill('color-accent-deep', roles.accent);
	const warningFill = fill('color-warning', warning);
	return {
		moves,
		tokens: {
			'color-bg': roles.background,
			'color-surface': roles.raised,
			'color-surface-2': surface2,
			'color-border': roles.edge,
			'color-border-strong': reach('color-border-strong', roles.strongEdge, CONTROL_CONTRAST),
			'color-text': roles.text,
			'color-text-muted': reach('color-text-muted', roles.mutedText, TEXT_CONTRAST),
			'color-accent': roles.accent,
			'color-accent-bright': accent,
			'color-accent-deep': accentFill,
			'color-accent-text': onFill(accentFill),
			'color-accent-soft': soft(roles.accent),
			'color-resource': reach('color-resource', roles.resource, TEXT_CONTRAST),
			'color-resource-soft': soft(roles.resource),
			'color-resource-line': line(roles.resource),
			'color-good': reach('color-good', roles.good, TEXT_CONTRAST),
			'color-good-soft': soft(roles.good),
			'color-good-line': line(roles.good),
			'color-success': reach('color-success', roles.success, TEXT_CONTRAST),
			'color-warning': warningFill,
			'color-warning-text': onFill(warningFill),
			'color-danger': reach('color-danger', roles.danger, TEXT_CONTRAST),
			'color-danger-soft': soft(roles.danger),
		},
	};
}

/*
 * A light counterpart for a terminal scheme that publishes none: the dark background becomes the
 * ink, the accents stay the scheme's own, and `derive` lifts each to its line on the light ground.
 * Which paper suits a scheme is the maintainer's pick, made per scheme from rendered candidates.
 */
/** Paper tinted by the scheme's own text colour, so the light theme reads as the scheme's. */
export const lightOnTintedPaper = (scheme: TerminalScheme): TerminalScheme => ({
	...scheme,
	background: mix(scheme.foreground, '#ffffff', 0.82),
	foreground: scheme.background,
	brightBlack: mix(scheme.background, scheme.foreground, 0.55),
});
/** Near-white paper with a trace of the scheme's background; the accents carry the identity. */
export const lightOnNearWhite = (scheme: TerminalScheme): TerminalScheme => ({
	...scheme,
	background: mix(scheme.background, '#ffffff', 0.95),
	foreground: scheme.background,
	brightBlack: mix(scheme.background, '#ffffff', 0.5),
});

/** A bundled theme from a published scheme, through the one mapping. */
export function bundledTheme(
	id: string,
	name: string,
	kind: ThemeKind,
	scheme: { base16: Base16 } | { terminal: TerminalScheme },
): CustomTheme {
	const roles =
		'base16' in scheme
			? rolesFromBase16(scheme.base16, kind)
			: rolesFromTerminal(scheme.terminal, kind);
	return { id, name, kind, tokens: derive(roles, kind).tokens };
}
