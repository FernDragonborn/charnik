/*
 * The homebrew form's fields: for each content type, which columns it offers, as which input, with
 * which choices and labels — and the one way a validation failure is said in the form's own words.
 * The writer (`homebrew.ts`) shares the column order and that wording.
 */
import { titleCase } from '#lib/util/format.ts';
import {
	CONTENT_TYPES,
	ROW_KIND,
	VALENCE,
	SIZES,
	ABILITIES,
	HIT_DICE,
	CASTER_TYPES,
	CASTER_SHARES,
	PREPARE_STYLES,
	RITUAL_SOURCES,
	SPELLS_AS_VALUES,
	SCHOOLS,
	RESOLUTIONS,
	HEAL_MODIFIERS,
	ITEM_CATEGORIES,
	RARITIES,
	FEAT_CATEGORIES,
	type ContentType,
} from './schemas';
import { SPECIES_OPTION_KINDS } from './schema-character';
import type { z } from 'zod';

type FieldKind = 'text' | 'textarea' | 'number' | 'bool' | 'enum' | 'systems' | 'slug';

export interface FieldDesc {
	name: string;
	label: string;
	kind: FieldKind;
	options?: readonly string[];
	required: boolean;
}

/** Enum-valued columns → their option list (single-sourced from the schemas). */
const ENUM_OPTS: Record<string, readonly string[]> = {
	size: SIZES,
	hit_die: HIT_DICE,
	caster: CASTER_TYPES,
	caster_share: CASTER_SHARES,
	prepare_style: PREPARE_STYLES,
	ritual_source: RITUAL_SOURCES,
	spells_as: SPELLS_AS_VALUES,
	school: SCHOOLS,
	resolution: RESOLUTIONS,
	heal_modifier: HEAL_MODIFIERS,
	category: ITEM_CATEGORIES,
	rarity: RARITIES,
	save_ability: ABILITIES,
	spell_ability: ABILITIES,
	valence: Object.values(VALENCE),
	// `kind` is a column on THREE types with unrelated vocab, so it's disambiguated below (like
	// `category`): species_option.kind = these; effect.kind = condition/effect; spell_slots.kind is a
	// free string (rendered as text).
	kind_species_option: SPECIES_OPTION_KINDS,
	kind_effect: Object.values(ROW_KIND),
	category_feat: FEAT_CATEGORIES, // feat.category (disambiguated below)
};
const BOOL_FIELDS = new Set(['concentration', 'ritual', 'repeatable']);
const NUMBER_FIELDS = new Set([
	'speed',
	'level',
	'subclass_level',
	'skills_choose',
	'multiclass_skills_choose',
	'languages',
	'weight_lb',
	'ac',
	'caster_from_level',
	'cantrips_known',
	'cantrips',
	'prepared_known',
	'spellbook_known',
	'spellbook_bonus',
	'spellbook_bonus_max_level',
	'spellbook_bonus_per_tier',
	'spellbook_copy_percent',
	'duration_rounds',
]);

// nicer labels (mirror the compendium's), falling back to Title Case of the column name
const LABELS: Record<string, string> = {
	name_en: 'Name',
	name_uk: 'Name (uk)',
	text_en: 'Description',
	text_uk: 'Description (uk)',
	hit_die: 'Hit die',
	primary_ability: 'Primary ability',
	spell_ability: 'Spellcasting ability',
	save_ability: 'Save',
	weight_lb: 'Weight (lb)',
	base_item_id: 'Base item',
	casting_time: 'Casting time',
	heal_modifier: 'Healing adds',
	higher_level: 'At higher levels',
	creature_type: 'Creature type',
	skills_choose: 'Skill choices',
	skills_from: 'Skill list',
	subclass_level: 'Subclass at level',
	caster_share: 'Caster share (multiclass)',
	caster_from_level: 'Casting from level',
	prepare_style: 'Prepare style',
	ritual_source: 'Rituals from',
	option_of: 'Option of',
	choose: 'Options to choose',
	language_grants: 'Languages taught',
	spells: 'Spells granted',
	spells_as: 'Spells are',
};
const label = (name: string): string => LABELS[name] ?? titleCase(name);

function kindOf(type: ContentType, name: string): FieldKind {
	if (name === 'systems') return 'systems';
	if (name === 'id') return 'slug';
	if (name === 'text_en' || name === 'text_uk') return 'textarea';
	if (name === 'category' && type === 'feat') return 'enum';
	if (name === 'kind' && (type === 'species_option' || type === 'effect')) return 'enum';
	if (ENUM_OPTS[name]) return 'enum';
	if (BOOL_FIELDS.has(name)) return 'bool';
	if (NUMBER_FIELDS.has(name)) return 'number';
	return 'text';
}
function optionsOf(type: ContentType, name: string): readonly string[] | undefined {
	if (name === 'category' && type === 'feat') return ENUM_OPTS.category_feat;
	if (name === 'kind' && type === 'species_option') return ENUM_OPTS.kind_species_option;
	if (name === 'kind' && type === 'effect') return ENUM_OPTS.kind_effect;
	return ENUM_OPTS[name];
}

/** One validation failure, said the way the FORM says it (UX-1): the field's own label plus what
 *  that field will accept — never the validator's "Invalid input: expected number, received nan",
 *  which names a type system the person filling in a form has no reason to know. The requirement is
 *  read off the same `kindOf`/`optionsOf` the inputs are built from, so it can't drift from what the
 *  widget actually allows. */
export function fieldIssue(
	type: ContentType,
	row: Record<string, string>,
	issue: z.core.$ZodIssue,
): string {
	const column = issue.path.join('.');
	if (!column) return issue.message;
	const name = label(column);
	if (!row[column]) return `${name} — fill this in`;
	const options = optionsOf(type, column);
	if (options) return `${name} — choose one of: ${options.join(', ')}`;
	switch (kindOf(type, column)) {
		case 'number':
			return `${name} — needs a number`;
		case 'bool':
			return `${name} — needs to be true or false`;
		case 'systems':
			return `${name} — pick at least one edition`;
		default:
			return `${name} — ${issue.message}`;
	}
}

/** Canonical column order for a type = its schema's declared field order. */
export function columnsFor(type: ContentType): string[] {
	const shape = (CONTENT_TYPES[type].schema as z.ZodObject).shape as Record<string, unknown>;
	return Object.keys(shape);
}

/**
 * Column order for a rewrite. An EXISTING file keeps the header it already has, with any column the
 * rows have gained appended — a person who rearranged their own CSV gets it back the way they left
 * it, and editing one row through the UI is not a reason to restyle their file. Only a file being
 * created has no header to respect, and takes the schema's order.
 *
 * Columns absent from the header but present in the rows are appended rather than dropped (localized
 * prose the loader would otherwise keep, a column a newer schema added).
 */
export function columnsWithExtras(
	type: ContentType,
	rows: Record<string, string>[],
	existingHeader: string[] = [],
): string[] {
	const cols = existingHeader.length ? existingHeader : columnsFor(type);
	const extras = [...new Set(rows.flatMap(Object.keys))].filter((c) => !cols.includes(c));
	return [...cols, ...extras];
}

/** Every editable field for a type, in schema order, with the input kind the form should render. */
export function fieldsFor(type: ContentType): FieldDesc[] {
	return (
		columnsFor(type)
			.filter((name) => name !== 'source') // source is fixed to Homebrew
			// a class's `ritual` is the column `ritual_source` replaces: still read, no longer offered
			.filter((name) => !(type === 'class' && name === 'ritual'))
			.map((name) => {
				const options = optionsOf(type, name);
				return {
					name,
					label: label(name),
					kind: kindOf(type, name),
					...(options ? { options } : {}),
					required: name === 'name_en' || name === 'systems',
				};
			})
	);
}

/** A blank draft for a type (all cells empty; systems defaults to nothing until the user picks). */
export function blankDraft(type: ContentType): Record<string, string> {
	const d: Record<string, string> = {};
	for (const name of columnsFor(type)) d[name] = '';
	return d;
}
