/*
 * Per-type content schemas (CSV row shapes), validated with zod.
 *
 * One schema per content type, SHARED by: the CSV loader, the content-editor forms, and
 * the content-health view (docs/plan.md "Data model (CSV)"). CSV cells are all strings;
 * schemas coerce numeric/boolean columns and treat empty cells as "absent" (EN fallback,
 * optional mechanics). Bad rows are flagged by the loader, never crashed on.
 *
 * Columns common to every type: id, systems, source, name_en/uk, text_en/uk, effects.
 * Localization is L2 suffixed columns (name_xx / text_xx); only en/uk are seeded, more can
 * be added without code changes (the loader discovers *_<lang> columns).
 *
 * `effects` is a `;`-separated list of tokens (see `effectsField` in `schema-cells.ts`). The effect ENGINE interprets
 * them (src/lib/effects/, optional/removable) — the schema only SPLITS the cell into tokens and
 * never rejects one (B12): an unknown/future token degrades to an inert note downstream, so
 * vocabulary growth never breaks older rows.
 */
import { z } from 'zod';
import { SYSTEMS } from '../rules/pipeline';
import {
	blankToUndef,
	splitList,
	optStr,
	reqStr,
	optNum,
	optInt,
	bool,
	enumDefault,
} from './schema-cells';
import { HEAL_MODIFIERS, SPELLS_AS, SPELLS_AS_VALUES } from './content-vocabulary';
import { LOC_STATUS_COL_BASE } from './loc-status';
import {
	baseRow,
	Size,
	Ability,
	RitualSourceColumn,
	School,
	Resolution,
	ItemCategory,
	Rarity,
	namedRow,
} from './schema-columns';
import {
	speciesSchema,
	speciesOptionSchema,
	classSchema,
	classFeatureSchema,
	subclassSchema,
	backgroundSchema,
	featSchema,
} from './schema-character';
import {
	spellSlotsSchema,
	classCastingSchema,
	advancementSchema,
	spellListsSchema,
} from './schema-lookup';

export { SYSTEMS }; // one owner in rules/pipeline (AUDIT F7/D2)

/** Bounded effect vocabulary — the only kinds the engine understands. Kept as its own list (not
 *  imported from `#lib/effects`) so content validation doesn't depend on the removable effects
 *  module; a test (`effects.test.ts`) guards it against drifting from the engine's `EFFECT_KINDS`. */
export const EFFECT_KINDS = [
	'flat_bonus',
	'set_override',
	'set_base',
	'block_bonus',
	'halve',
	'double',
	'advantage',
	'disadvantage',
	'grant_proficiency',
	'grant_roll',
	'grant_value',
	'extra_attack',
	'weapon_rule',
	'form',
	'damage_sensitivity',
	'apply_condition',
	'condition_immunity',
	'grant_resource',
	'reroll',
	'min_die',
	'auto_fail',
	'auto_succeed',
	'note',
	'blocks_concentration',
	'blocks_spellcasting',
	'damage_reroll',
	'ignores_armor_speed_penalty',
	'regain_on_initiative',
	'on_event',
	'plugin',
] as const;

export { splitList }; // the one list splitter, called by its schema's name everywhere it is used

// --- Enumerations -------------------------------------------------------------

// Option lists are exported (single source) so the homebrew authoring form renders identical
// selects — a value the form offers is by construction a value the schema accepts.
// SIZES/ABILITIES are owned by rules/core (AUDIT F3) and re-exported for the form imports.
export { SIZES, ABILITY_IDS as ABILITIES } from '../rules/core';
export * from './content-vocabulary';

/** Spell. Semi-structured upcasting in `higher_level`; resolution + save_ability drive
 *  the combat sheet's resolution tag. Caster-wide DC/attack are computed, never stored. */
const spellSchema = baseRow.extend({
	level: z.coerce.number().int().min(0).max(9),
	school: School,
	casting_time: reqStr, // "1 action" | "1 bonus action" | "1 reaction" | "1 minute" ...
	range: reqStr, // "60 feet" | "Self" | "Touch" | "Self (15-foot cone)"
	components: reqStr, // subset of V,S,M e.g. "V,S,M"
	material: optStr,
	duration: reqStr, // "Instantaneous" | "Concentration, up to 1 minute" | "8 hours"
	concentration: bool,
	ritual: bool,
	classes: optStr, // comma list of class ids that can learn it
	resolution: enumDefault(Resolution, 'none'),
	save_ability: z.preprocess(blankToUndef, Ability.optional()),
	damage: optStr, // "8d6 fire" base damage/effect summary
	/** What a healing spell adds to its `damage` dice (`HEAL_MODIFIER`); blank adds nothing. */
	heal_modifier: z.preprocess(blankToUndef, z.enum(HEAL_MODIFIERS).optional()),
	higher_level: optStr, // upcast / cantrip-scaling PROSE (the fallback for non-scalar upcasts)
	// Structured upcast (docs/internals/rules-core.md ▸ Spellcasting): a `;`-list of `kind[:type]:formula` tokens
	// (`damage:per_slot(1d6)`, `count:slot+1`) evaluated at cast time. Language-agnostic (a formula,
	// NOT prose — no locale siblings). Optional: old user CSVs without it load, falling back to
	// `higher_level` prose. See src/lib/effects/upcast.ts.
	upcast: optStr,
});

/** Item / equipment. Weapon, armor, shield, gear, tool, pack, ammunition.
 *
 *  Everything that applies to SOME items rides in `tags` (`martial, melee, versatile:1d10` /
 *  `armor:heavy, ac:18, dex_cap:0, str_min:15`) — see `item-tags.ts` and the column-or-tag rule in
 *  docs/plan.md. What stays a column applies to every item, or has grown its own grammar. */
const itemSchema = baseRow.extend({
	category: ItemCategory,
	/** `name` / `name:value`, comma-separated. The only place the app learns what an item IS. */
	tags: optStr,
	damage: optStr, // "1d8 slashing" — dice + type, multi-type as "1d6 slashing; 1d4 radiant"
	/** The mundane item this one is built from (same source); empty cells inherit from it. */
	base_item_id: optStr,
	bonus_choice: optStr,
	/** What one found instance is called before its bonus, for a `+1/+2/+3` row that has no base to
	 *  borrow a name from: "Wand of the War Mage" for "Wand of the War Mage, +1, +2, or +3". The words
	 *  before the comma are the book's, so they are a column rather than a cut of the heading. Prose,
	 *  localized like `material` (`instance_name_<loc>`). */
	instance_name: optStr,
	/** The answers a row ASKS for, when the SRD prints one entry and lets the item someone found name
	 *  the rest: Ring of Resistance's gemstone, Armor of Resistance's type. A comma list of ids the
	 *  row's own `item_choice` tokens are pointed at; blank means the row asks nothing. */
	choice_options: optStr,
	rarity: z.preprocess(blankToUndef, Rarity.optional()),
	cost: optStr, // "15 gp"
	weight_lb: optNum,
});

/** A language. Simple reference content the builder picks from. `category` groups them: 2014 uses
 *  Standard / Exotic; 2024 (SRD 5.2.1) reorganized into Standard / Rare — both vocabularies are
 *  allowed so each edition renders its own RAW grouping. */
const languageSchema = baseRow.extend({
	category: enumDefault(z.enum(['standard', 'exotic', 'rare']), 'standard'),
	speakers: optStr, // typical speakers (2014 only; 2024 dropped this)
	script: optStr, // per-language script (2014 only; 2024 dropped this)
});

/** What a state row IS. Poisoned and Bless are the same fact — something currently modifying the
 *  character — and were two content types only because they were authored at different times, which
 *  is a distinction the person writing a pack should never have had to learn (CONDEFF). One type
 *  now, with the kind naming the two UIs that still differ: a condition is a binary (or levelled)
 *  toggle the rules name, an effect is a "+" catalog entry carrying a duration.
 *  OPEN, like every other kind column: a pack may name a third and it reaches the panel as itself. */
export const ROW_KIND = { condition: 'condition', effect: 'effect' } as const;

/** Whether a state is something you WANT. It replaced `negative`, a boolean whose default was
 *  inverted between the two old types — so merging them meant picking whose default won for every
 *  row of the other, a question with no right answer. It also says more: Bless and a cover bonus
 *  were both "not negative", which is not the same fact as Poisoned being harmful. Blank reads
 *  `neutral`. OPEN — a pack may name its own and it renders as the neutral case. */
export const VALENCE = { harmful: 'harmful', helpful: 'helpful', neutral: 'neutral' } as const;
export type Valence = (typeof VALENCE)[keyof typeof VALENCE];

/** A state the character is under: a condition (Poisoned, exhaustion) or a runtime effect (Bless,
 *  half cover). Mechanics ride in `effects` like every other type; the columns here are the union of
 *  what the two kinds need, and each kind leaves the other's blank. */
const effectSchema = baseRow.extend({
	kind: optStr,
	valence: optStr,
	/** Ladder height for a LEVELED condition (exhaustion). 1 = a plain binary condition (a toggle in
	 *  the conditions picker); >1 = a level 0..max_level shown as a stepper, its `effects` scaling off
	 *  the `exhaustion`/level var. The play cap is DATA — a homebrew 10-rung exhaustion sets
	 *  max_level=10 and Just Works (D19), no code change. Generalizes to PF2e valued conditions. */
	max_level: z
		.preprocess((v) => (v === '' || v == null ? 1 : v), z.coerce.number().int().min(1))
		.default(1),
	/** Optional default duration the "+" picker applies; the round counter auto-expires it. */
	duration_rounds: optInt,
	ends_with: optStr,
	/** A yes/no expression that ends the effect the moment it holds (Rage: `hp<=0 or has_condition.unconscious`). */
	ends_if: optStr,
	exhaustion_on_end: optInt,
	expires_after: z.preprocess(blankToUndef, z.literal('attack').optional()),
	// ponytail: `derived_when` (a predicate that auto-activates a state, e.g. bloodied = hp_percent<50)
	// is deliberately NOT added yet — `is_bloodied` already works as a computed flag exposed via the
	// unified read vocab, and a derived predicate would need DAG-ordering against hp_max with no second
	// consumer to justify it. Add the column when a second derived state actually needs it (A2 defer).
});

/** Monster / NPC stat block (compendium). Headline stats are structured columns; the
 *  full traits/actions text stays verbatim in `text_en`. `cr` is a string (fractions). */
const monsterSchema = baseRow.extend({
	size: Size,
	creature_type: reqStr, // "aberration" | "beast (dinosaur)" | "fiend (demon)" …
	alignment: optStr,
	ac: optInt,
	initiative: optStr, // "+3 (13)"
	hp: optInt,
	hp_formula: optStr, // "20d10 + 40"
	speed: optStr, // "10 ft., Swim 40 ft."
	str: optInt,
	dex: optInt,
	con: optInt,
	int: optInt,
	wis: optInt,
	cha: optInt,
	str_save: optInt,
	dex_save: optInt,
	con_save: optInt,
	int_save: optInt,
	wis_save: optInt,
	cha_save: optInt,
	cr: optStr, // "10" | "1/2" | "1/8" | "0"
	resistances: optStr,
	immunities: optStr,
	/** The CONDITIONS a creature is immune to, where its source prints them on a line of their own.
	 *  SRD 5.1 does, and its "Damage Immunities" line already uses `;` between its own groups, so
	 *  the two cannot share a cell there. SRD 5.2.1 prints ONE "Immunities" line — damage, `;`,
	 *  conditions — and its pack keeps that line whole in `immunities`. Each mirrors its source. */
	condition_immunities: optStr,
	vulnerabilities: optStr,
	gear: optStr,
	senses: optStr,
	languages: optStr,
	skills: optStr,
	/** The stat block's attacks, as `<name>:<to hit>:<reach or range>:<dice> <type>[, <dice> <type>]`
	 *  joined by `; ` — a compound column with its own grammar, like `damage`. Every other combat
	 *  number a creature has was already a column; this was the one that lived only in `text_en`, and
	 *  a form that replaces your attacks (Wild Shape) cannot read prose. Written by the converters,
	 *  which are the only things allowed to read a value out of the SRD's sentences. */
	attacks: optStr,
});

/** Piece 3: a spend-option on a granted resource (Ki → Flurry of Blows, Channel Divinity → …).
 *  Keyed by `resource_id` (a grant_resource id — a FLAT namespace, not a content ref). `cost` is an
 *  L2 value expression (`1`, `spell_level`, or `x` = player-picked variable spend); `action` is a
 *  bounded token (apply_condition / apply_effect:<id> / heal / roll / attack:<weapon id>[:<count>] /
 *  gain_action / rest:short|long / restore_resource:<id> / spend_resource:<id>[:<n>] /
 *  gain_slot:<level> / note); `action_type`
 *  places it in the turn economy.
 *  Carries name/text (shown in the picker) but is NOT a browsable article. */
const ACTION_TYPES = ['action', 'bonus_action', 'reaction', 'free'] as const;
export const OPTION_CADENCE = { turn: 'turn' } as const;
/** The `resource_id` of an option an item gives that is paid with the item itself — a potion
 *  drunk, a flask thrown — out of the inventory entry it is offered for. */
export const OPTION_PAID_WITH_ITEM = 'item';

const resourceOptionSchema = namedRow
	.extend({
		resource_id: optStr,
		cost: optStr,
		action: optStr,
		action_type: enumDefault(z.enum(ACTION_TYPES), 'action'),
		cadence: z.preprocess(blankToUndef, z.literal(OPTION_CADENCE.turn).optional()),
		// optional L2 boolean guard: the option is greyed/unrunnable unless it evaluates true (e.g.
		// `is_combat_start` for Persistent Rage — offerable only at initiative). Empty → always available.
		available: optStr,
		// the bare id of the feature, feat or trait that GIVES this option, when that is not the row
		// granting the pool: Land's Aid spends a use of Wild Shape, and only a Circle of the Land druid
		// has it. An item or a variety of one gives it as `item:<id>` / `option:<id>`, and it is
		// offered once per inventory entry holding that row. Empty → whoever has the pool has it.
		granted_by: optStr,
	})
	.refine((row) => row.resource_id || (row.granted_by && (!row.cost || row.cost === '0')), {
		path: ['resource_id'],
		message: 'An option needs a resource or a granting feature with no pool cost',
	});

/**
 * A resource POOL, by name (RES-NAME). `grant_resource:<id>:…` names the pool by id — the id is the
 * identity: the key in `play.resourcesSpent` on disk and what `resource_option.resource_id` joins to.
 * This row is where the pool is CALLED something, and it exists because the name cannot be derived
 * from the id: 2024's monk pool is granted as `focus` by the feature "Monk's Focus" and is called
 * **Focus Points**, and `bardic_inspiration` is granted by two different features, so no granting
 * feature can own the name either. Carrying it as content also makes it translatable, which a name
 * computed inside the engine never could be.
 *
 * No columns beyond the base ones: id + name/text per locale is the whole point. A pool with no row
 * still works — the display falls back to a title-cased id, so this is additive for homebrew.
 */
const resourceSchema = namedRow;

/** What a weapon property DOES, keyed by the word a weapon's tag carries: `mastery:vex` on the
 *  item, `vex` here. A name and the rule's own text — the tag says which weapon has the property,
 *  this row is where a player reads what it means. Its `effects` are read per ATTACK, for the weapon
 *  that carries the property, never gathered onto the whole character. */
const weaponPropertySchema = baseRow;

/**
 * One of several things a row is: a variety of an item the book prints once (a Belt of Hill Giant
 * Strength), or one of the options a class feature has the character choose between (a Pact Boon).
 * One type for both, because both are "this row, answered with one of these, each with tokens of
 * its own" — which a word (`choice_options`) or a number (`bonus_choice`) cannot carry.
 */
const optionSchema = baseRow.extend({
	/** The parent row as `<type>:<id>` — `item:belt_of_giant_strength`,
	 *  `class_feature:warlock_pact_boon`. Matched by edition and never by source, as a class feature
	 *  is matched to its class, so a homebrew option attaches to a shipped row. */
	option_of: reqStr,
	/** An item variety's own rarity; blank inherits the parent's. */
	rarity: z.preprocess(blankToUndef, Rarity.optional()),
	/** An item variety's own price and weight, the item columns' names; blank inherits the parent's.
	 *  A Potion of Healing and a Supreme one are one article and cost what each costs. */
	cost: optStr,
	weight_lb: optNum,
	/** The id of another option the character must hold first (an invocation that names a boon). */
	requires: optStr,
	/** The class level the option opens at; blank is the level its parent is gained at. */
	level: optInt,
	/** The rituals this option lets its class cast (`RITUAL_SOURCE`), as a class row states its own. */
	ritual_source: RitualSourceColumn,
	/** How many more cantrips its class knows, from that class's own list ("You know one extra
	 *  cantrip from the Cleric spell list"); summed into the class's cantrip cap. */
	cantrips: optInt,
	spells: optStr,
	spells_as: enumDefault(z.enum(SPELLS_AS_VALUES), SPELLS_AS.prepared),
	/** The languages this row teaches, as a comma list of language ids, where `any` is one more of
	 *  the player's choice (`thieves_cant,any` — "You know Thieves' Cant and one other language of
	 *  your choice"). The builder lists the named ones as known and adds the choices to its count. */
	language_grants: optStr,
	/** What each pick of this option asks (`OPTION_ANSWER`); an option that asks may be taken once per
	 *  answer, and its `option_choice` tokens read that answer. Blank asks nothing. */
	answer: optStr,
});

// --- Registry: type name → { schema, file glob, column order for unparse } -----

export const CONTENT_TYPES = {
	species: { schema: speciesSchema, filebase: 'species' },
	species_option: { schema: speciesOptionSchema, filebase: 'species_options' },
	class: { schema: classSchema, filebase: 'classes' },
	class_feature: { schema: classFeatureSchema, filebase: 'class_features' },
	background: { schema: backgroundSchema, filebase: 'backgrounds' },
	feat: { schema: featSchema, filebase: 'feats' },
	spell: { schema: spellSchema, filebase: 'spells' },
	item: { schema: itemSchema, filebase: 'items' },
	language: { schema: languageSchema, filebase: 'languages' },
	effect: { schema: effectSchema, filebase: 'effects' },
	monster: { schema: monsterSchema, filebase: 'monsters' },
	subclass: { schema: subclassSchema, filebase: 'subclasses' },
	spell_slots: { schema: spellSlotsSchema, filebase: 'spell_slots' },
	class_casting: { schema: classCastingSchema, filebase: 'class_casting' },
	spell_lists: { schema: spellListsSchema, filebase: 'spell_lists' },
	resource_option: { schema: resourceOptionSchema, filebase: 'resource_options' },
	resource: { schema: resourceSchema, filebase: 'resources' },
	weapon_property: { schema: weaponPropertySchema, filebase: 'weapon_properties' },
	advancement: { schema: advancementSchema, filebase: 'advancement' },
	option: { schema: optionSchema, filebase: 'options' },
} as const;

export type ContentType = keyof typeof CONTENT_TYPES;

/** Type names and filebases that are no longer types of their own, and what they resolve to — with
 *  the `kind` a row of such a file gets when it does not say otherwise. `conditions_*.csv` keeps its
 *  name, its header and every row it had: the merge is ours, and making a pack author re-declare
 *  their own file for it would be charging them for our tidying (CONDEFF). */
export const TYPE_ALIASES: Readonly<Record<string, { type: ContentType; kind: string }>> = {
	condition: { type: 'effect', kind: ROW_KIND.condition },
	conditions: { type: 'effect', kind: ROW_KIND.condition },
};

/** Rules/lookup tables — data the engine consumes, NOT browsable articles (no name/text). The
 *  compendium, search and article views skip these. */
const LOOKUP_TYPES = new Set<ContentType>([
	'spell_slots',
	'class_casting',
	'spell_lists',
	'resource_option', // named, but a linked spend-table — not a browsable article
	'resource', // a pool's display name; its rules text lives on the feature that grants it
	'weapon_property', // read where the weapon is — the attack row, the mastery picker
	'advancement', // the XP a level takes; no name, no text
]);

/** A browsable content type (an ARTICLE: shows in compendium + search). */
export const isBrowsable = (t: ContentType): boolean => !LOOKUP_TYPES.has(t);

/** A type whose rows carry TRANSLATABLE prose — a superset of the browsable ones. `resource` and
 *  `resource_option` are not articles, but their names are read off the sheet (a pool's name, an
 *  action's label), so they need the translate view as much as a spell does; the pure lookup tables
 *  (slot matrices, join rows) have no prose at all. Asked of the schema rather than kept as a second
 *  list, so a new type is translatable exactly when it actually declares a name. */
export const hasProse = (t: ContentType): boolean =>
	'name_en' in (CONTENT_TYPES[t].schema as z.ZodObject).shape;

/** The localizable prose bases that carry per-locale columns (`name_uk`, `text_de`, `material_fr`,
 *  `higher_level_uk`). Kept in ONE place — the loader re-attach, the translate write path and this
 *  type all key off it — so "which columns are translatable" has a single source of truth. */
export const PROSE_BASES = ['name', 'text', 'material', 'higher_level', 'instance_name'] as const;
export type ProseBase = (typeof PROSE_BASES)[number];

/** Localized prose columns the strict per-type schema strips (it declares only name/text en+uk) and
 *  the loader re-attaches. Typed by the prose bases so ONLY real `<base>_<loc>` columns are allowed —
 *  arbitrary junk columns stay off the row. Reads come back `string | undefined`
 *  (`noUncheckedIndexedAccess`), which is the intended "missing translation → EN fallback" signal. */
type ProseLocaleColumns = Partial<Record<`${ProseBase}_${string}`, string>>;

export * from './loc-status';

/** Tracked-status columns the strict per-type schema strips (it declares no `loc_status_*`) and the
 *  loader re-attaches, mirroring the prose columns. Value is the raw cell string (validated to a
 *  LocStatus at read via isLocStatus); reads come back `string | undefined` (noUncheckedIndexedAccess). */
type LocStatusColumns = Partial<Record<`${typeof LOC_STATUS_COL_BASE}_${string}`, string>>;

/** The validated, coerced data a loaded row of type `T` carries: the zod-inferred model for `T` PLUS
 *  the re-attached prose-locale + tracked-status columns. This is what replaces the old
 *  `Record<string, unknown>` bag — reads like `spell.data.level` are now `number`, not `unknown`. */
export type RowData<T extends ContentType> = z.infer<(typeof CONTENT_TYPES)[T]['schema']> &
	ProseLocaleColumns &
	LocStatusColumns;

/** A column name of type `T`'s model (used to type grouping/facet keys so `row.data[key]` is
 *  provably safe — no cast). `& string` drops any non-string index keys. */
export type RowColumn<T extends ContentType> = keyof z.infer<(typeof CONTENT_TYPES)[T]['schema']> &
	string;

/** Validate one raw CSV row for a given type. Returns zod's SafeParseReturn, **narrowed to the
 *  schema for `T`** (so `res.data` is that type's shape at a literal call site, not the union). */
export function parseRow<T extends ContentType>(
	type: T,
	row: Record<string, unknown>,
): ReturnType<(typeof CONTENT_TYPES)[T]['schema']['safeParse']> {
	return CONTENT_TYPES[type].schema.safeParse(row) as ReturnType<
		(typeof CONTENT_TYPES)[T]['schema']['safeParse']
	>;
}
