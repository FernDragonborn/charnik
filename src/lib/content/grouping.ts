/*
 * Compendium grouping + filtering — per content type. Every type gets its own primary
 * groupings (spells by level, monsters by CR, …) plus a universal "Source" grouping and an
 * "A–Z" fallback; and a primary filter facet plus the always-present Source filter. Pure —
 * the page just drives these.
 */
import { rowName, type ContentGraph, type LoadedRow } from './loader';
import { itemRarities } from './options';
import { getSpellAccess } from './spellAccess';
import { titleCase } from '#lib/util/format.ts';
import type { Translate } from '#lib/i18n/index.ts';
import { SYSTEMS, type ContentType } from './schemas';
import { sourceLabel } from './detail';
import { HOMEBREW_SOURCE } from './homebrew';

/** A homebrew row ranks ABOVE a shipped one — so a fork-to-homebrew edit always sits above the SRD
 *  original it overrides (the decided collision default: coexist, don't hide — PLAN Editor mode). */
const homebrewRank = (r: LoadedRow) => (r.source === HOMEBREW_SOURCE ? 0 : 1);

/** Homebrew-first, then A–Z — for the flat "A–Z" grouping (which already sorted by name). */
const compareRows = (a: LoadedRow, b: LoadedRow): number =>
	homebrewRank(a) - homebrewRank(b) || rowName(a).localeCompare(rowName(b));

/** Float homebrew rows to the top of a group while PRESERVING the existing relative order otherwise
 *  (JS sort is stable) — so grouped views only change when a homebrew row is present, never reshuffle
 *  the shipped order. */
const homebrewFirst = (rows: LoadedRow[]): LoadedRow[] =>
	[...rows].sort((a, b) => homebrewRank(a) - homebrewRank(b));

/** How new a row's edition is. SYSTEMS is ordered oldest→newest, so its index IS the ranking and no
 *  edition id is named here — a `'5.5e' ===` test would be the 5e-ism docs/internals/compatibility.md warns of. */
const editionRank = (r: LoadedRow): number =>
	Math.max(-1, ...r.systems.map((s) => (SYSTEMS as readonly string[]).indexOf(s)));

/**
 * Comparator for a BROWSE list: by displayed name, newest edition first within an article's pair.
 *
 * A list view must apply this itself. `groupRows` only sorts stably on one key, so a list that skips
 * it renders raw graph order — which is file order, and that looks alphabetical only by accident of
 * how the SRD CSVs happen to be written; a homebrew file (rows appended as authored) or any content
 * pack ordered differently renders unsorted. Newest-edition-first used to fall out of the order the
 * content roots happened to load in; it is said out loud here instead, in the layer that cares.
 * Sort the whole pool BEFORE any cap, so the visible window is the first N by name, not a slice of
 * an arbitrary order.
 */
export const byDisplayName =
	(nameOf: (row: LoadedRow) => string, locale?: string) =>
	(a: LoadedRow, b: LoadedRow): number =>
		nameOf(a).localeCompare(nameOf(b), locale) || editionRank(b) - editionRank(a);

export interface Grouping {
	key: string;
	/** The catalog key for the label. A grouping is named by what it groups BY, which is the app's own
	 *  vocabulary — and this module is pure and has no locale, so the view says the word. Most read
	 *  from `contentField`, the same catalog the homebrew form labels its inputs from; the three that
	 *  do not are display choices rather than column names (an item's `category` reads as "Type"). */
	labelKey: string;
}

/** Type-specific groupings (Source + A–Z are appended for every type). */
const GROUPINGS: Partial<Record<ContentType, Grouping[]>> = {
	spell: [
		{ key: 'level', labelKey: 'contentField.level' },
		{ key: 'school', labelKey: 'contentField.school' },
	],
	monster: [
		{ key: 'cr', labelKey: 'contentField.cr' },
		{ key: 'creature_type', labelKey: 'compendium.groupByType' },
	],
	item: [
		// `category` carries the kind since ITEM-TAGS folded `item_type` away — and it groups better
		// than that column ever did, which had 54 distinct values because magic rows held prose in it.
		{ key: 'category', labelKey: 'compendium.groupByType' },
		{ key: 'rarity', labelKey: 'contentField.rarity' },
	],
	class_feature: [{ key: 'class_id', labelKey: 'contentField.class_id' }],
	feat: [{ key: 'category', labelKey: 'contentField.category' }],
	background: [{ key: 'source', labelKey: 'contentField.source' }],
	species: [{ key: 'source', labelKey: 'contentField.source' }],
	species_option: [{ key: 'species_id', labelKey: 'compendium.groupBySpecies' }],
	language: [{ key: 'category', labelKey: 'contentField.category' }],
	option: [{ key: 'option_of', labelKey: 'contentField.option_of' }],
};

/** What a spell is asked by that is not one column: the classes that may take it, from the access
 *  index, and the two flags a caster plans around. */
const SPELL_CLASS = 'spell_class';
const SPELL_TRAIT = 'spell_trait';
const SPELL_TRAITS = ['concentration', 'ritual'] as const;

/** What a type's list can be narrowed by, the question asked most often first. The source is offered
 *  last for every type. */
const FACETS: Partial<Record<ContentType, Grouping[]>> = {
	spell: [
		{ key: SPELL_CLASS, labelKey: 'contentField.class_id' },
		{ key: 'level', labelKey: 'contentField.level' },
		{ key: SPELL_TRAIT, labelKey: 'compendium.facetTraits' },
		{ key: 'school', labelKey: 'contentField.school' },
	],
	monster: [
		{ key: 'cr', labelKey: 'contentField.cr' },
		{ key: 'creature_type', labelKey: 'compendium.groupByType' },
	],
	item: [
		{ key: 'category', labelKey: 'compendium.groupByType' },
		{ key: 'rarity', labelKey: 'contentField.rarity' },
	],
	feat: [{ key: 'category', labelKey: 'contentField.category' }],
	class_feature: [
		{ key: 'class_id', labelKey: 'contentField.class_id' },
		{ key: 'level', labelKey: 'contentField.level' },
	],
	species_option: [{ key: 'species_id', labelKey: 'compendium.groupBySpecies' }],
	language: [{ key: 'category', labelKey: 'contentField.category' }],
};

export const filtersFor = (type: ContentType): Grouping[] => [
	...(FACETS[type] ?? []),
	{ key: 'source', labelKey: 'contentField.source' },
];

/** The picked values by facet key. A facet with none picked is absent. */
export type FacetPicks = Record<string, string[]>;

export function togglePick(picks: FacetPicks, key: string, value: string): FacetPicks {
	const held = picks[key] ?? [];
	const values = held.includes(value) ? held.filter((v) => v !== value) : [...held, value];
	const { [key]: _replaced, ...rest } = picks;
	return values.length ? { ...rest, [key]: values } : rest;
}

export const pickedCount = (picks: FacetPicks): number =>
	Object.values(picks).reduce((sum, values) => sum + values.length, 0);

/** Any of the values picked in one facet, and that in every facet with a pick: "Wizard or Sorcerer,
 *  of level 3". A spell's two traits are the exception: picking both asks for a spell that has both. */
export const matchesPicks = (
	row: LoadedRow,
	picks: FacetPicks,
	graph?: ContentGraph | null,
): boolean =>
	Object.entries(picks).every(([key, wanted]) => {
		const has = fieldValues(row, key, graph);
		return key === SPELL_TRAIT
			? wanted.every((value) => has.includes(value))
			: wanted.some((value) => has.includes(value));
	});

const cap = (s: string) => titleCase(s);

export function groupingsFor(type: ContentType): Grouping[] {
	const base = GROUPINGS[type] ?? [];
	const out = [...base];
	if (!out.some((g) => g.key === 'source'))
		out.push({ key: 'source', labelKey: 'contentField.source' });
	out.push({ key: 'none', labelKey: 'compendium.groupByAZ' });
	return out;
}

/** The app's own word for a value of a column, where it has one: a school, a rarity, a category is
 *  the app's vocabulary and reads in the reader's language. */
const VALUE_CATALOG: Readonly<Record<string, string>> = {
	'spell.school': 'spellSchool',
	'item.rarity': 'itemRarity',
	'item.category': 'itemCategory',
	'feat.category': 'featCategory',
	[`spell.${SPELL_TRAIT}`]: 'spellTrait',
};

/**
 * A grouping or facet value as the reader sees it: a source by its friendly label, a class by its
 * row's name, a vocabulary value by its catalog word, anything else as the data wrote it — a
 * homebrew school reads exactly as its author spelled it.
 */
export function valueLabel(
	value: string,
	key: string,
	{ type, t, graph }: { type: ContentType; t: Translate; graph?: ContentGraph | null | undefined },
): string {
	if (key === 'source') return sourceLabel(value);
	if (key === 'level')
		return value === '0' && type === 'spell'
			? t('spellLevel.cantrips')
			: t('spellLevel.group', { values: { level: Number(value) } });
	if (key === 'class_id' || key === SPELL_CLASS) {
		const row = graph?.list('class').find((r) => r.id === value);
		if (row) return rowName(row);
	}
	const catalog = VALUE_CATALOG[`${type}.${key}`];
	return catalog ? t(`${catalog}.${value.toLowerCase()}`, { default: cap(value) }) : cap(value);
}

// The grouping/facet key is a runtime config string, so `r.data` is a union with no shared index —
// scan entries (rather than index by a dynamic key) to read the cell type-safely, no cast.
const fieldVal = (r: LoadedRow, key: string): string => {
	for (const [column, v] of Object.entries(r.data))
		if (column === key)
			return v == null || v === '' ? '' : String(Array.isArray(v) ? v.join(', ') : v);
	return '';
};

/** The column an item is filed under more than once: a row the book prints once and finds at
 *  several rarities stands in each of them (`itemRarities`). */
const RARITY_KEY = 'rarity';

/**
 * Every value a row has for a grouping or facet key — one, except where the row is several things
 * at the table. A grouping key never answers empty: a row with no value still has to land in a bucket.
 */
export function fieldValues(r: LoadedRow, key: string, graph?: ContentGraph | null): string[] {
	if (key === 'source') return [r.source];
	if (r.type === 'item' && key === RARITY_KEY) {
		const rarities = itemRarities(r, graph);
		if (rarities.length) return rarities;
	}
	if (r.type === 'spell' && key === SPELL_CLASS)
		return graph
			? [
					...new Set(
						getSpellAccess(graph)
							.classesForSpell(r.effectiveId)
							.map((c) => c.classId),
					),
				]
			: [];
	if (r.type === 'spell' && key === SPELL_TRAIT)
		return SPELL_TRAITS.filter((trait) => r.data[trait]);
	return [fieldVal(r, key)];
}

/** Distinct non-empty values of a field across rows (for filter chips), sorted. */
export function distinctValues(
	rows: LoadedRow[],
	key: string,
	graph?: ContentGraph | null,
): string[] {
	const set = new Set<string>();
	for (const r of rows) for (const v of fieldValues(r, key, graph)) if (v) set.add(v);
	const byValue =
		key === 'cr'
			? (a: string, b: string) => crValue(a) - crValue(b)
			: (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
	return [...set].sort(byValue);
}

/** CR sorts numerically (with 1/8 < 1/4 < 1/2 < 1); spell levels ascending; else A–Z. */
const crValue = (s: string) =>
	s.includes('/') ? Number(s.split('/')[0]) / Number(s.split('/')[1]) : Number(s);

/** Group rows by the chosen key into labelled buckets, ordered sensibly.
 *
 *  Takes the translator rather than answering with keys: a heading is a WORD composed with a value
 *  (a spell level, a CR) as often as it is the bucket's own data, and a caller that got back
 *  `{key, values} | string` would have to re-decide which of the two it was holding. */
export function groupRows(
	rows: LoadedRow[],
	key: string,
	{ type, t, graph }: { type: ContentType; t: Translate; graph?: ContentGraph | null },
): { label: string; rows: LoadedRow[] }[] {
	if (key === 'none') {
		return [{ label: '', rows: [...rows].sort(compareRows) }];
	}
	const buckets = new Map<string, LoadedRow[]>();
	for (const r of rows)
		for (const raw of fieldValues(r, key, graph)) {
			const k = raw || '—';
			const bucket = buckets.get(k) ?? [];
			bucket.push(r);
			buckets.set(k, bucket);
		}
	const keys = [...buckets.keys()];
	if (type === 'spell' && key === 'level') keys.sort((a, b) => Number(a) - Number(b));
	else if (type === 'monster' && key === 'cr') keys.sort((a, b) => crValue(a) - crValue(b));
	else keys.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

	const label = (k: string) => {
		if (type === 'monster' && key === 'cr') return t('compendium.groupCR', { values: { cr: k } });
		return valueLabel(k, key, { type, t, graph });
	};
	return keys.map((k) => ({ label: label(k), rows: homebrewFirst(buckets.get(k) ?? []) }));
}
