import type { Translate } from '#lib/i18n/index.ts';

/** Feet → metres to one decimal, a NUMBER: the catalog says the unit and the decimal mark in the
 *  reader's language (`units.distance`, `{metres, number}`), metric in parentheses after imperial. */
export const metres = (ft: number): number => Math.round(ft * 0.3048 * 10) / 10;

/** 1 → "1st", 2 → "2nd", 11 → "11th" … (spell-level labels, feature lists). */
export const ordinal = (n: number): string =>
	`${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || Math.floor(n / 10) === 1 ? 0 : n % 10]}`;

/** "sleight_of_hand" / "animal-handling" → "Sleight Of Hand" / "Animal Handling". Handles BOTH
 *  separators (snake ids AND legacy hyphens) — the one title-caser (AUDIT F1). */
export const titleCase = (s: string): string =>
	s.replace(/[-_]/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());

/** A content-type id as it reads in a sentence: `spell_lists` → "spell lists". Lower-case on
 *  purpose — these appear mid-message ("…a spell lists row"), not as headings. */
export const contentTypeLabel = (type: string): string => type.replace(/_/g, ' ');

/** An unknown thrown value → its message string (`e.message` or `String(e)`). The one place this
 *  ubiquitous try/catch pattern lives (AUDIT F6). */
export const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * A value of UNKNOWN shape → the text to show, or `fallback` when it isn't text.
 *
 * For data that came off disk as JSON (a draft envelope, a homebrew cell): `String(v)` on an object
 * renders the literal `"[object Object]"` into the UI, which is the failure `no-base-to-string`
 * exists to catch. A number is worth rendering; an object or an absent value is not.
 */
export const asText = (v: unknown, fallback = ''): string =>
	typeof v === 'string'
		? v
		: typeof v === 'number' || typeof v === 'boolean'
			? String(v)
			: fallback;

/** A signed modifier for display: 5 → "+5", −2 → "−2", 0 → "0" (a zero modifier reads plain, no
 *  sign — the sheet's convention for abilities/skills/saves). Real minus glyph. One formatter (F2). */
export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

/** What an ability is CALLED, short: `dex` → "DEX", "СПР". The catalog holds the word and the id's
 *  own upper case is the fallback, which is what a node test and a caller with no locale read. Takes
 *  the translator rather than reaching for one, so this module stays a leaf — the ONE place the
 *  `abilityShort` catalog is named (docs/internals/ui.md ▸ Strings live in the catalogs). */
export const abilityShortLabel = (ability: string, translate?: Translate): string =>
	translate
		? translate(`abilityShort.${ability}`, { default: ability.toUpperCase() })
		: ability.toUpperCase();

/** A multiclass prerequisite as read: "STR 13 or DEX 13", "DEX 13 + WIS 13". */
export const multiclassScoresLabel = (
	alternatives: readonly (readonly string[])[],
	min: number,
	translate: Translate,
): string =>
	alternatives
		.map((alt) => alt.map((a) => `${abilityShortLabel(a, translate)} ${min}`).join(' + '))
		.join(` ${translate('build.classes.or')} `);

/** How long ago something was saved, in the reader's units ("5 min ago"): a draft, a roster entry. */
export function savedAgo(iso: string, t: Translate, now = Date.now()): string {
	const min = Math.floor((now - new Date(iso).getTime()) / 60000);
	if (min < 1) return t('drafts.agoNow');
	if (min < 60) return t('drafts.agoMinutes', { values: { count: min } });
	const hr = Math.floor(min / 60);
	if (hr < 24) return t('drafts.agoHours', { values: { count: hr } });
	return t('drafts.agoDays', { values: { count: Math.floor(hr / 24) } });
}
