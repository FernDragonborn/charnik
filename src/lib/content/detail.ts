/*
 * Pure "content → view" helpers shared by the Compendium and the Spellbook (both are the
 * same two-pane shape: a grouped list + a wiki detail rendered from the CSV row). No Svelte —
 * unit-testable. This is the DETAIL half, which WikiDetail renders; the list half is `entry-list.ts`.
 */
import {
	LOCALE_TAG,
	type ContentGraph,
	type LoadedRow,
	type LoadedRowOf,
} from '#lib/content/loader.ts';
import { asText, titleCase } from '#lib/util/format.ts';
import { costSaid } from '#lib/rules/currency.ts';
import { PROSE_BASES, type ContentType } from '#lib/content/schemas.ts';
import { cellText, localizedCell } from './prose';
import type { Said, SaidText } from '#lib/util/say.ts';
import { packNameOf } from './disk';
import { ITEM_TAG, parseBonusChoices, parseItemTags, type ItemTags } from './item-tags';
import { resolveItem } from './resolved-item';
import { columnHidden, columnLinks, columnWords, subclassFeatureWords } from './column-reading';
import { fieldLabel, meaningful, type MetaCell, distance } from './detail-cells';
import { type SpellModel, buildSpell } from './detail-spell';
import { type AbilityScore, type MonsterModel, buildMonster } from './detail-monster';

/** Columns never shown as a meta cell (identity / localization / rendered elsewhere). */
const COMMON = new Set([
	'id',
	'systems',
	'source',
	'name_en',
	'name_uk',
	'text_en',
	'text_uk',
	'effects',
	'higher_level',
	'instance_name',
]);

/** Tags that keep a cell of their own, so folding eight item columns into one did not cost the
 *  detail view its vocabulary — an armour still says "STR min 15", not a word buried in a list.
 *  Everything else joins one "Properties" cell. The words come from `itemTag`, the one catalog that
 *  names a tag (`content/item-tags.ts`). */
const CELL_TAGS = new Set([
	'ac',
	'dex_cap',
	'str_min',
	'armor',
	'mastery',
	ITEM_TAG.range,
	'ammo',
	'stealth_disadvantage',
	'attunement',
]);
/** What a labelled tag with no value says, where plain "Yes" would be less than the column said. */
const BARE_TAG_VALUE: Record<string, string> = {
	stealth_disadvantage: 'contentValue.disadvantage',
	attunement: 'contentValue.required',
};

/** A tag's own word: the `itemTag` catalog, with the raw name as the fallback — the same lookup the
 *  attack row's kind line makes, so a tag reads identically in both places. */
const tagWord = (name: string): SaidText => ({ key: `itemTag.${name}`, fallback: name });

/** An item's `tags` cell → meta cells. A tag's VALUE is data unless it is itself a tag word
 *  (`armor:heavy`), which the same lookup covers: `mastery:nick` finds no entry and reads "nick".
 *
 *  A property word a pack DESCRIBES (`propertyRows`, word → its `weapon_property` row) brings that
 *  row with its cell: the mastery reads as the row's own name, and the cell can say what each word
 *  in it does. */
function tagCells(
	raw: unknown,
	propertyRows: ReadonlyMap<string, LoadedRow>,
	locale: string,
	range: ReturnType<typeof weaponRange>,
): MetaCell[] {
	const labelled: MetaCell[] = [];
	const properties: string[] = [];
	const propertyRules: LoadedRow[] = [];
	for (const [name, value] of parseItemTags(raw)) {
		if (range && name === ITEM_TAG.range) continue;
		const rule = propertyRows.get(name === ITEM_TAG.mastery ? value : name);
		if (name === ITEM_TAG.mastery && rule)
			labelled.push([tagWord(name), localizedName(rule, locale), [rule]]);
		else if (CELL_TAGS.has(name))
			labelled.push([
				tagWord(name),
				value
					? {
							// an armour's WEIGHT is its own word: "heavy" agrees with a different noun than a
							// heavy weapon's does, and only one of the two can win a shared key
							key: name === ITEM_TAG.armor ? `armorCategory.${value}` : `itemTag.${value}`,
							fallback: titleCase(value),
						}
					: { key: BARE_TAG_VALUE[name] ?? 'contentValue.yes', fallback: 'Yes' },
			]);
		else {
			properties.push(
				value && name !== range?.rangeTag ? `${titleCase(name)} (${value})` : titleCase(name),
			);
			if (rule) propertyRules.push(rule);
		}
	}
	return properties.length
		? [[fieldLabel('properties'), properties.join(', '), propertyRules], ...labelled]
		: labelled;
}

// Prose columns are localized `<base>_<loc>` — the read itself lives in `./prose`. PROSE_LOC matches
// the suffixed variants so the meta grid can skip them (they're rendered as prose, not as k/v cells).
const localized = localizedCell;

/** A content row's display NAME in `locale`, falling back to EN then the id (AUDIT F9 — the one
 *  localized-name reader). NB translate view deliberately does NOT use this (it wants an empty
 *  string, not an EN fallback, to mark "not yet translated"). */
export const localizedName = (row: LoadedRow, locale: string): string =>
	String(row.data[`name_${locale}`] || row.data.name_en || row.id);

const PROSE_LOC = new RegExp(`^(?:${PROSE_BASES.join('|')})_${LOCALE_TAG}$`);

const RANGE_TAGS = [ITEM_TAG.range, ITEM_TAG.ammunition, ITEM_TAG.thrown];

function rangeValue(raw: string | undefined): SaidText {
	const feet = Number(/^[\s_]*(\d+)(?:[\s_]*(?:ft|feet)\.?)?[\s_]*$/.exec(raw ?? '')?.[1]);
	if (!Number.isSafeInteger(feet) || feet <= 0)
		return { key: 'contentValue.rangeUnspecified', fallback: 'Unspecified' };
	return distance(feet);
}

function weaponRange(tags: ItemTags) {
	if (!tags.has(ITEM_TAG.ranged)) return;
	const rangeTag = RANGE_TAGS.find((tag) => tags.get(tag));
	const raw = rangeTag ? tags.get(rangeTag) : undefined;
	const distances = raw?.split('/') ?? [];
	const [normal, long] = distances.length <= 2 ? distances : [];
	const cells: MetaCell[] = [
		[fieldLabel('normal_range'), rangeValue(normal)],
		[fieldLabel('long_range'), rangeValue(long)],
	];
	return { rangeTag, cells };
}

/** Deep-link path to a compendium entry. `source` is IN the path (encoded) because a slug is unique
 *  only per TYPE, not across sources/editions ("fireball" exists in both 5e and 5.5e) — so the unique
 *  identity is type:source:id. `base` is the app base path ('' on desktop, the repo subpath on Pages).
 *  One builder shared by the compendium row-click and the command-palette jump so the URL can't drift. */
export function compendiumEntryPath(
	base: string,
	type: string,
	source: string,
	id: string,
): string {
	return `${base}/compendium/${type}/${encodeURIComponent(source)}/${id}`;
}

/** User-facing label for a source tag — the raw "SRD 5.1 / 5.2.1" are too technical, show the
 *  game edition. The underlying `source` value stays exact (CC-BY attribution + identity); this is
 *  a DISPLAY map only. Unknown sources (homebrew, third-party) pass through unchanged. The edition
 *  is named without the publisher's trademark (`docs/internals/content.md` ▸ What a source is
 *  called). */
const SOURCE_LABELS: Record<string, string> = {
	'SRD 5.1': '5e (2014)',
	'SRD 5.2.1': '5.5e (2024)',
};
export function sourceLabel(source: string): string {
	return SOURCE_LABELS[source] ?? source;
}

/** Format a row's `systems` array as a short edition label. */
export function editionLabel(systems: unknown): string {
	const arr = Array.isArray(systems)
		? systems.map((s: unknown) => asText(s))
		: [asText(systems)].filter(Boolean);
	return arr.join(' · ');
}

export interface DetailModel {
	/** The row this was built from (`type:source:id`) — what a per-row preference is keyed by, and
	 *  what tells two editions of the same article apart. */
	rowId: string;
	/** The content locale the article was built in — what the view reads any further prose in. */
	locale: string;
	eyebrow: Said[]; // "Level 3" + "Evocation" (spell), or the type name — joined by the view
	title: string;
	abilities: AbilityScore[]; // monster STR..CHA block (empty otherwise)
	meta: MetaCell[]; // k/v cells (Casting time, Range, Components, Duration, …)
	bodyHtml: string; // text_en — rendered as HTML (content may contain markup)
	higherLevel: string; // higher_level, if any
	/** What one found instance is called before its bonus (`instance_name`); '' when the row has none. */
	instanceName?: string;
	source: SaidText; // attribution line
	license: string; // the file's #content-license (e.g. CC-BY-4.0), '' when the file declares none
	monster?: MonsterModel; // present for type === 'monster' → dedicated stat-block layout
	spell?: SpellModel; // present for type === 'spell' → dedicated spell layout
}

/**
 * A `+1/+2/+3` row is one entry and three items, and its rarity is the rung's: the row's own
 * `rarity` can state only one of them, so where the ladder states each, the ladder is what is said —
 * one cell per rung, in place of a single rarity that is wrong for the other two and of the
 * column's raw grammar. None when the ladder states no rarity.
 */
function rarityRungCells(d: LoadedRow['data']): MetaCell[] {
	return parseBonusChoices('bonus_choice' in d ? asText(d.bonus_choice) : '')
		.filter((rung) => rung.rarity)
		.map((rung): MetaCell => [
			{ key: 'contentField.rarityAtBonus', values: { bonus: rung.bonus } },
			{ key: `itemRarity.${rung.rarity ?? ''}`, fallback: titleCase(rung.rarity ?? '') },
		]);
}

/** What `buildDetail` is told beyond the row — each of it by a caller that has the graph. */
export interface DetailContext {
	locale?: string;
	graph?: ContentGraph | null;
	/** For a spell: the classes that can take it, from the reverse access index. */
	availableTo?: SpellModel['availableTo'];
	/** For an item: property word → the `weapon_property` row that says what it does, in the item's
	 *  own edition (`weaponPropertyRowsFor`). */
	propertyRows?: ReadonlyMap<string, LoadedRow>;
}

const NO_PROPERTY_ROWS: ReadonlyMap<string, LoadedRow> = new Map();

/** A subclass's features, as the one cell that says what the subclass is. */
function subclassCells(
	row: LoadedRow,
	graph: ContentGraph | null | undefined,
	locale: string,
): MetaCell[] {
	if (row.type !== 'subclass') return [];
	const words = subclassFeatureWords(row, graph, locale);
	return words ? [[fieldLabel('features'), words]] : [];
}

/** "Level 3" + "Evocation", or "Cantrip". */
const spellEyebrow = ({ level, school }: LoadedRowOf<'spell'>['data']): SaidText[] => [
	Number(level) === 0
		? { key: 'compendium.levelCantrip', fallback: 'Cantrip' }
		: {
				key: 'compendium.levelNth',
				values: { level: Number(level) },
				fallback: `Level ${String(level)}`,
			},
	...(school
		? [
				{
					key: `spellSchool.${String(school).toLowerCase()}`,
					fallback: titleCase(String(school)),
				},
			]
		: []),
];

/** One column as a cell: its own words where the app has them, the raw value where it does not. */
function columnCell(
	column: string,
	raw: unknown,
	from: { from: LoadedRow; graph: ContentGraph | null | undefined; locale: string },
): MetaCell {
	const label = fieldLabel(column);
	const value =
		columnWords(column, raw, from) ??
		(asText(raw) === 'true' ? { key: 'contentValue.yes', fallback: 'Yes' } : cellText(raw));
	const links = columnLinks(column, raw, from);
	return links ? [label, value, [], links] : [label, value];
}

/** Every column that is neither identity nor prose, as label and value. */
function metaCells(
	row: LoadedRow,
	of: Required<Pick<DetailContext, 'locale' | 'propertyRows'>> & {
		graph: DetailContext['graph'] | undefined;
	},
): MetaCell[] {
	const { locale, propertyRows, graph } = of;
	const rungCells = rarityRungCells(row.data);
	const skip = new Set([...COMMON, ...(rungCells.length ? ['rarity', 'bonus_choice'] : [])]);
	const range =
		row.type === 'item' && row.data.category === 'weapon'
			? weaponRange(graph ? resolveItem(graph, row).tags : parseItemTags(row.data.tags))
			: undefined;
	const cells = Object.entries(row.data)
		.filter(([k, v]) => !skip.has(k) && !columnHidden(k) && !PROSE_LOC.test(k) && meaningful(v))
		.flatMap(([k, v]): MetaCell[] => {
			if (k === 'tags') return tagCells(v, propertyRows, locale, range);
			if (k === 'cost') return [[fieldLabel(k), costSaid(v)]];
			return [columnCell(k, v, { from: row, graph, locale })];
		});
	return [...cells, ...(range?.cells ?? []), ...rungCells, ...subclassCells(row, graph, locale)];
}

/** Build the right-pane wiki detail model for a content row. */
export function buildDetail(
	row: LoadedRow,
	type: ContentType,
	{ locale = 'en', availableTo, propertyRows = NO_PROPERTY_ROWS, graph }: DetailContext = {},
): DetailModel {
	const d = row.data;
	// fields every type's DetailModel shares (title/prose/attribution); the branch adds its own
	// eyebrow/meta/higherLevel + the dedicated monster/spell block.
	const common = {
		rowId: row.effectiveId,
		locale,
		title: localized(d, 'name', locale),
		abilities: [] as AbilityScore[],
		bodyHtml: localized(d, 'text', locale),
		// The PACK is named beside the source tag, because the tag is not proof of anything: a pack
		// declares its own `#content-source`, so one stamping `SRD 5.2.1` renders as "5.5e (2024)" exactly
		// like the shipped SRD does. The folder it came from is the fact the app actually knows.
		source: {
			key: 'compendium.sourceLine',
			values: { source: sourceLabel(row.source), pack: packNameOf(row.root) },
			fallback: `Source: ${sourceLabel(row.source)} · ${packNameOf(row.root)}`,
		},
		license: row.license ?? '',
	};
	if (row.type === 'monster')
		return { ...common, eyebrow: [], meta: [], higherLevel: '', monster: buildMonster(row) };
	if (row.type === 'spell')
		return {
			...common,
			eyebrow: spellEyebrow(row.data),
			meta: [],
			higherLevel: localized(d, 'higher_level', locale),
			spell: buildSpell(row, availableTo, locale),
		};
	const meta = metaCells(row, { locale, propertyRows, graph });
	return {
		...common,
		eyebrow: [{ key: `contentType.${type}`, fallback: titleCase(type) }],
		meta,
		higherLevel: localized(d, 'higher_level', locale),
		instanceName: localized(d, 'instance_name', locale),
	};
}
