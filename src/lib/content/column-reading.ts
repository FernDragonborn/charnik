/**
 * How an article reads a column that is not prose: a list of references said as the names they
 * point at, or plumbing for the engine that the article leaves out. A column not in
 * the table reads as its cell, which is right for a value a player reads as written — a hit die, a
 * speed, a prerequisite.
 */
import type { ContentGraph, LoadedRow } from './loader';
import type { ContentType } from './schemas';
import { localizedProse } from './prose';
import { splitList } from './schema-cells';
import { LANGUAGE_OF_CHOICE } from '../character/features';
import type { SaidText } from '#lib/util/say.ts';

type ColumnReading =
	/** The engine's, said by the rules it drives and by the prose beside it. */
	| 'hidden'
	/** Ids of a word the app's own catalog names (`skillName.athletics`). */
	| { catalog: string }
	/** Ids of rows of one type, read in the article's own source first. */
	| { rows: ContentType };

const SKILLS = { catalog: 'skillName' } as const;
const ABILITIES = { catalog: 'abilityName' } as const;
const CLASSES = { rows: 'class' } as const;
const WEAPON_KINDS = { catalog: 'itemTag' } as const;
const ARMOR_KINDS = { catalog: 'armorCategory' } as const;

const COLUMN_READING: Readonly<Record<string, ColumnReading>> = {
	skills: SKILLS,
	skills_from: SKILLS,
	saves: ABILITIES,
	ability_choices: ABILITIES,
	ability_choice: ABILITIES,
	primary_ability: ABILITIES,
	multiclass_prereq: ABILITIES,
	weapon_profs: WEAPON_KINDS,
	multiclass_weapon_profs: WEAPON_KINDS,
	armor_profs: ARMOR_KINDS,
	multiclass_armor_profs: ARMOR_KINDS,
	spell_ability: ABILITIES,
	spell_abilities: ABILITIES,
	spell_choice_ability: ABILITIES,
	class_id: CLASSES,
	spell_choice_lists: CLASSES,
	origin_feat_spell_list: CLASSES,
	swap_cantrip_list: CLASSES,
	cantrip_choice: CLASSES,
	subclass_id: { rows: 'subclass' },
	species_id: { rows: 'species' },
	origin_feat: { rows: 'feat' },
	tools: { rows: 'item' },
	language_grants: { rows: 'language' },
	spells: { rows: 'spell' },
	swap_cantrip: { rows: 'spell' },
	requires: { rows: 'option' },
	option_of: 'hidden',
	option_label: 'hidden',
	kind: 'hidden',
	choose: 'hidden',
	choose_on_rest: 'hidden',
	spells_as: 'hidden',
	spell_choice: 'hidden',
	spell_slots: 'hidden',
	boost_choice: 'hidden',
	skill_choice_kinds: 'hidden',
	expertise_slots: 'hidden',
	skill_slots: 'hidden',
	mastery_slots: 'hidden',
	feat_choice: 'hidden',
	prepare_style: 'hidden',
	caster_share: 'hidden',
	ritual_source: 'hidden',
	starting_equipment: 'hidden',
	short_rest_heal: 'hidden',
	short_rest_slots: 'hidden',
	short_rest_slot_pool: 'hidden',
	short_rest_slot_max: 'hidden',
	resource_id: 'hidden',
	granted_by: 'hidden',
	available: 'hidden',
	cadence: 'hidden',
	action: 'hidden',
	answer: 'hidden',
	valence: 'hidden',
	ends_if: 'hidden',
	ends_with: 'hidden',
	expires_after: 'hidden',
};

/** Is this column left out of an article? */
export const columnHidden = (column: string): boolean => COLUMN_READING[column] === 'hidden';

/** The words a reference column holds, or null when it is not one (or names nothing). A spell's
 *  `@level` reads as the level it comes at; an id the graph has no row for reads as itself. */
/** The article a column is read in: its row, the graph its references resolve in, its language. */
export interface ColumnContext {
	from: LoadedRow;
	graph: ContentGraph | null | undefined;
	locale: string;
}

export function columnWords(
	column: string,
	cell: unknown,
	{ from, graph, locale }: ColumnContext,
): SaidText | null {
	const reading = COLUMN_READING[column];
	if (!reading || reading === 'hidden') return null;
	const words = splitList(cell).map((entry) => {
		if (entry === LANGUAGE_OF_CHOICE && column === 'language_grants')
			return { catalog: 'contentValue', id: 'ofChoice' };
		if ('catalog' in reading) {
			const ids = entry.split('|');
			const word = (id: string) => ({ catalog: reading.catalog, id: id.trim() });
			return ids.length > 1 ? { either: ids.map(word) } : word(entry);
		}
		return namedEntry(entry, reading.rows, { from, graph, locale }).label;
	});
	return listOf(words);
}

/** One entry of a reference column: the row it names, read in the article's own source first, and
 *  what it reads as — a spell's `@level` as the level it comes at, an id with no row as itself. */
function namedEntry(
	entry: string,
	type: ContentType,
	{ from, graph, locale }: ColumnContext,
): { label: string; row: LoadedRow | null } {
	const [id = entry, level] = entry.split('@');
	const rows = graph?.list(type) ?? [];
	const row =
		rows.find((r) => r.id === id && r.source === from.source) ??
		rows.find((r) => r.id === id) ??
		null;
	const name = row ? localizedProse(row, 'name', locale) || id : id;
	return { label: level ? `${name} (${level})` : name, row };
}

/** A name in an article that opens the row it names. */
export interface ColumnLink {
	label: string;
	row: LoadedRow;
}

/**
 * The rows a reference column names, each to be a link to its own article — or null
 * when the column names no rows, or names one the graph does not hold, which then reads as words.
 */
export function columnLinks(
	column: string,
	cell: unknown,
	context: ColumnContext,
): ColumnLink[] | null {
	const reading = COLUMN_READING[column];
	if (!reading || reading === 'hidden' || !('rows' in reading)) return null;
	const links: ColumnLink[] = [];
	for (const entry of splitList(cell)) {
		const { label, row } = namedEntry(entry, reading.rows, context);
		if (!row) return null;
		links.push({ label, row });
	}
	return links.length ? links : null;
}

/** Words said as one list; with no catalog to hand, a catalog word falls back to its id. */
type ListWord = string | { catalog: string; id: string } | { either: readonly ListWord[] };
const plainWord = (w: ListWord): string =>
	typeof w === 'string' ? w : 'either' in w ? w.either.map(plainWord).join(' or ') : w.id;

function listOf(words: readonly ListWord[]): SaidText | null {
	if (!words.length) return null;
	const fallback = words.map(plainWord).join(', ');
	return { key: 'contentValue.list', values: { items: { words } }, fallback };
}

/** A subclass's features by the level they come at — what the subclass IS, since its row carries no
 *  prose of its own. */
export function subclassFeatureWords(
	subclass: LoadedRow,
	graph: ContentGraph | null | undefined,
	locale: string,
): SaidText | null {
	const features = (graph?.list('class_feature') ?? [])
		.filter((f) => f.data.subclass_id === subclass.id && f.source === subclass.source)
		.sort((a, b) => Number(a.data.level) - Number(b.data.level));
	const words = features.map(
		(f) => `${localizedProse(f, 'name', locale)} (${String(f.data.level)})`,
	);
	return listOf(words);
}
