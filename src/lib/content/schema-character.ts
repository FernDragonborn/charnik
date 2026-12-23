/*
 * The CSV columns of what a character is built from: species, classes and their features, backgrounds,
 * feats.
 */
import { z } from 'zod';
import {
	blankToUndef,
	optStr,
	reqStr,
	optInt,
	csvList,
	boolDefault,
	enumDefault,
} from './schema-cells';
import { FEAT_CATEGORIES, SPELLS_AS, SPELLS_AS_VALUES } from './content-vocabulary';
import {
	baseRow,
	Size,
	Ability,
	HitDie,
	CasterType,
	CasterShare,
	PrepareStyle,
	RitualSourceColumn,
} from './schema-columns';

// --- Per-type schemas ---------------------------------------------------------

/** Playable species / race. 5e ability bonuses ride on the species (via `effects`);
 *  5.5e moves them to the background — so ASI-bearing rows are usually system-split. */
const speciesCastingColumns = {
	spells: optStr,
	spell_abilities: z.preprocess(blankToUndef, csvList(z.array(Ability).min(1)).optional()),
	ritual_source: RitualSourceColumn,
	spell_slots: z.preprocess(blankToUndef, z.enum(['shared', 'resource_only']).optional()),
	swap_cantrip: optStr,
	swap_cantrip_list: optStr,
	/** A class whose list the player picks one cantrip from at build (2014 High Elf: `wizard`). */
	cantrip_choice: optStr,
};

export const speciesSchema = baseRow.extend({
	...speciesCastingColumns,
	/** The languages the species teaches, in `language_grants`' grammar (`common,any`). */
	language_grants: optStr,
	size: Size,
	/** Walking speed in feet. */
	speed: z.coerce.number().int(),
	creature_type: optStr, // default "humanoid"
	/** A "+N to M abilities of your choice" ASI (5e Half-Elf), encoded `NxM` (e.g. `1x2`). The
	 *  fixed part rides on `effects`; abilities already boosted there are excluded from the choice. */
	boost_choice: optStr,
	/** How many SKILL proficiencies of the player's choice this species grants — the same
	 *  choice-grant `feat.skill_choice` carries, on the other kind of row that grants one. Folded
	 *  into `build.speciesSkills`, which is a pick of its own and never eats the class's count. */
	skill_choice: optInt,
	/** A FEAT of the player's choice: `any`, or a comma list of feat ids to choose between — the
	 *  "list or keyword" grammar `ability_choice` already uses. A species whose feat is FIXED says so
	 *  on `effects` instead; this column exists because the species that make this shape famous all
	 *  offer a choice, and a choice of one is not one. */
	feat_choice: optStr,
});

/** A sub-choice within a species: a 2014 **subrace** (Hill Dwarf) or a 2024 in-species
 *  **lineage / legacy / ancestry** choice. Linked to its parent by `species_id`; carries its own
 *  ASI + traits via the common `effects`/`text`. `option_label` overrides the picker heading
 *  (e.g. "Subrace" vs "Lineage") when the default from `kind` isn't right. */
/** The kinds a species sub-choice can be (2014 subrace vs 2024 lineage/legacy/ancestry), plus
 *  `variant` — a trait set offered BESIDE the usual one rather than under it. That is how an optional
 *  rule reaches a player here: a row of its own, at the point where the trait it stands in for is
 *  granted, never a settings shelf to enable before building. */
export const SPECIES_OPTION_KINDS = [
	'subrace',
	'lineage',
	'legacy',
	'ancestry',
	'variant',
] as const;
export const speciesOptionSchema = baseRow.extend({
	...speciesCastingColumns,
	/** The languages the lineage adds to its species' (2014 High Elf's extra one). */
	language_grants: optStr,
	species_id: reqStr,
	kind: enumDefault(z.enum(SPECIES_OPTION_KINDS), 'subrace'),
	option_label: optStr,
	/** Like `species.boost_choice` — a "+N to M of your choice" ASI carried by the sub-option. */
	boost_choice: optStr,
	/** Like `species.skill_choice` — a sub-option may be the thing that grants the skills. */
	skill_choice: optInt,
	/** Like `species.feat_choice` — and the commonest home for it, since a species that grants a feat
	 *  is usually a VARIANT of one that does not. */
	feat_choice: optStr,
});

/** A class. Subclass features live in class_features keyed by class_id+level. */
export const classSchema = baseRow.extend({
	hit_die: HitDie,
	primary_ability: optStr, // comma list of Ability
	// Every SRD class has exactly 2 save proficiencies, but the schema allows 1..6 so a homebrew
	// class with a different count isn't rejected (additive, SRD data still validates).
	saves: csvList(z.array(Ability).min(1).max(6)),
	caster: enumDefault(CasterType, 'none'),
	/** Multiclass share (defaults follow `caster` if blank — resolved in the rules layer). */
	caster_share: z.preprocess(blankToUndef, CasterShare.optional()),
	/** Spellcasting shape: prepared (choose from a set each rest) vs known (fixed learned list). */
	prepare_style: z.preprocess(blankToUndef, PrepareStyle.optional()),
	/** Which spells this class casts as rituals (`RITUAL_SOURCE`); blank = it cannot. A subclass
	 *  that states its own overrides this — see `subclass.ritual_source`. */
	ritual_source: RitualSourceColumn,
	/** The column `ritual_source` replaces, still read so a homebrew class written with it keeps
	 *  its rituals: `true` with no `ritual_source` reads as `prepared`. Not offered by the editor. */
	ritual: boolDefault(false),
	/** Id of the `spell_slots` table this class uses (e.g. `full`, `pact`, or a homebrew id). */
	slot_table: optStr,
	spell_ability: z.preprocess(blankToUndef, Ability.optional()),
	skills_choose: optInt,
	skills_from: optStr, // comma list of skill ids
	/** Additional-class choices use the class's own skill list. */
	multiclass_skills_choose: optInt,
	/** Bare tool ids granted outright, and a tool tag for each choice. */
	multiclass_tools: optStr,
	multiclass_tool_choices: optStr,
	/** Proficiency grants. Comma lists of normalized categories: weapons = simple/martial (+
	 *  specific weapon ids for the Rogue/Bard/Wizard picks); armor = light/medium/heavy/shield.
	 *  BLANK = unconstrained (lenient — proficient with all). */
	weapon_profs: optStr,
	armor_profs: optStr,
	/** What the class hands over when it is NOT the character's first (SRD ▸ Multiclassing): same
	 *  lists, `none` for nothing. Blank = the full lists above. */
	multiclass_armor_profs: optStr,
	multiclass_weapon_profs: optStr,
	/** The scores a multiclass needs at 13: `,` = and, `|` = or (`str|dex`, `dex,wis`). */
	multiclass_prereq: optStr,
	subclass_level: optInt,
	/** Levels at which this class grants an ASI-or-feat slot (e.g. "4,6,8,12,14,16,19" for Fighter).
	 *  Data, not a class-name switch — derived from the SRD progression by the converters. */
	asi_levels: csvList(z.array(z.number().int()).default([]), Number),
	/** What the row hands out at 1st level, as lines of alternatives (`content/starting-equipment.ts`).
	 *  A class's is read for the STARTING class only — multiclassing hands out no kit. */
	starting_equipment: optStr,
});

/** Linked table: a class feature granted at a level (incl. ASI/feat slot markers).
 *  `subclass_id` is blank for base-class features, set for subclass features. */
export const classFeatureSchema = baseRow.extend({
	class_id: reqStr,
	level: z.coerce.number().int().min(1).max(20),
	subclass_id: optStr,
	/** skill-expertise CHOICES this feature unlocks, a ladder of `count@level` steps
	 *  (`level-gate.ts`) so ONE feature row can carry a progressive grant (SRD models Rogue
	 *  Expertise as a single L1 row that also grants +2 at L6 → `"2@1,2@6"`; Bard 2024 `"2@2,2@9"`,
	 *  2014 `"2@3,2@10"`). Curated onto the row like `effects` (not in the prose); empty → 0. */
	expertise_slots: optStr,
	skill_slots: optStr,
	/** weapon-mastery CHOICES this feature unlocks, in the same ladder `expertise_slots` uses and
	 *  summed by the same reader — 2024 Barbarian `"2@1,1@4,1@10"` is two kinds at 1st and one more
	 *  at 4th and 10th. Only two SRD classes grow it (the Weapon Mastery column of their Features
	 *  table); the other three say a flat two and name no table. Curated onto the row like
	 *  `effects`; empty → 0. */
	mastery_slots: optStr,
	/** How many of this feature's OPTIONS the character picks — the rows of the `option` type that
	 *  name it in `option_of` (a Pact Boon's three, the Eldritch Invocations). The same ladder as the
	 *  two columns above and the same reader; empty → the feature asks nothing. */
	choose: optStr,
	/** A FEAT this feature has the character choose, in a slot of its own — 2024 Fighting Style, "You
	 *  gain a Fighting Style feat of your choice". The species column's grammar, where a word may
	 *  also name a feat CATEGORY (`fighting_style`), so a homebrew style joins the menu unedited. */
	feat_choice: optStr,
	/** The languages this row teaches, as a comma list of language ids, where `any` is one more of
	 *  the player's choice (`thieves_cant,any` — "You know Thieves' Cant and one other language of
	 *  your choice"). The builder lists the named ones as known and adds the choices to its count. */
	/** The spells this feature gives its class, `id@level` by class level, or a bare id from the
	 *  feature's own level (`content.md` ▸ At a level is `@`). How they are had is `spells_as`. */
	spells: optStr,
	/** `SPELLS_AS`; blank is `prepared`. */
	spells_as: enumDefault(z.enum(SPELLS_AS_VALUES), SPELLS_AS.prepared),
	/** Which rest reopens a feature's single option choice. */
	choose_on_rest: z.preprocess(blankToUndef, z.enum(['short', 'long']).optional()),
	cantrips: optInt,
	spellbook_school: optStr,
	spellbook_bonus: optInt,
	spellbook_bonus_max_level: optInt,
	spellbook_bonus_per_tier: optInt,
	spellbook_copy_percent: z.preprocess(
		blankToUndef,
		z.coerce.number().int().min(1).max(100).optional(),
	),
	/** Shared spell-slot levels a feature can restore on a Short Rest, as an L2 budget. */
	short_rest_slots: optStr,
	short_rest_slot_pool: optStr,
	short_rest_slot_max: optInt,
	short_rest_heal: optStr,
	language_grants: optStr,
});

/** A subclass (one per class in SRD 5.2.1). Its features live in class_features with
 *  `subclass_id` set; `subclass_level` on the class says when one is chosen. */
export const subclassSchema = baseRow.extend({
	class_id: reqStr,
	/** Casting subclasses (Eldritch Knight / Arcane Trickster / Blood Hunter's Profane Soul) carry
	 *  the caster descriptor here — active from the subclass's grant level. All optional; a
	 *  non-casting subclass leaves them blank. */
	caster: z.preprocess(blankToUndef, CasterType.optional()),
	caster_share: z.preprocess(blankToUndef, CasterShare.optional()),
	prepare_style: z.preprocess(blankToUndef, PrepareStyle.optional()),
	slot_table: optStr,
	spell_ability: z.preprocess(blankToUndef, Ability.optional()),
	/** Ritual casting as THIS SUBCLASS has it, overriding its class's `ritual_source`: the way a
	 *  class with no ritual casting gains it through one subclass, or a subclass caster has its own. */
	ritual_source: RitualSourceColumn,
	/** Class level at which this subclass's spellcasting comes online (e.g. 3 for EK/AT). */
	caster_from_level: optInt,
	/** Which class's spell LIST this subclass draws from — a comma list of bare class ids. RAW an
	 *  Eldritch Knight / Arcane Trickster learns from the WIZARD list, not the Fighter's or Rogue's
	 *  (they have none), so access can't be inferred from `class_id`. Data, never a class-name
	 *  branch in code: a homebrew subclass naming two lists gets their union. Blank → the subclass
	 *  reaches only what `spell_lists` rows grant it directly. */
	spell_list: optStr,
});

/** Background. 5.5e backgrounds carry the ability boosts + an origin feat. */
export const backgroundSchema = baseRow.extend({
	skills: optStr, // comma list of skill ids
	tools: optStr,
	languages: optInt,
	/** 5.5e: which abilities the +2/+1 (or +1/+1/+1) may go to. */
	ability_choices: optStr,
	/** 5.5e: granted origin feat id. */
	origin_feat: optStr,
	/** The spell list that granted feat is PINNED to, as a bare class id — the SRD's "Magic Initiate
	 *  (Cleric)". Blank when the feat names no list, and then the player chooses one. */
	origin_feat_spell_list: optStr,
	/** What the row hands out at 1st level (`content/starting-equipment.ts`). */
	starting_equipment: optStr,
});

/** Feat. `category` distinguishes 5.5e origin/general/fighting-style; `prereq` is text. */
export const featSchema = baseRow.extend({
	category: enumDefault(z.enum(FEAT_CATEGORIES), 'general'),
	prereq: optStr,
	repeatable: boolDefault(false),
	/** Half-feat ability choice (curated from SRD): the abilities this feat's +1 may go to, as a
	 *  comma list (`str,dex` — Grappler) or `any` (all six — Epic Boons). Empty = not a half-feat.
	 *  The builder shows an ability picker and folds the +1 into `abilityBoosts`. */
	ability_choice: optStr,
	/** choice-grant: how many proficiencies of the player's choice this feat grants (Skilled = 3).
	 *  The builder shows a "pick N" chooser; skills fold into `build.featSkills`. */
	skill_choice: optInt,
	/** What the proficiency choice may be answered with, as a comma list of
	 *  `PROFICIENCY_CHOICE_KIND` words. Blank = skills only; `skill,tool` is Skilled's "any
	 *  combination of three skills or tools", where a picked tool lands in `build.tools`. A list,
	 *  so a third kind is a word and not a column. */
	skill_choice_kinds: optStr,
	/** choice-grant: the spells this feat teaches, as `spell level:count` pairs (Magic Initiate =
	 *  `0:2,1:1` — two cantrips and one level-1 spell). The feat becomes a caster profile of its
	 *  own, so the counts ARE its cantrip/known caps and the ordinary spell picker asks the
	 *  question. */
	spell_choice: optStr,
	/** Which class spell LISTS may draw from, as a comma list of class ids (`cleric,druid,wizard`).
	 *  The player picks one; a repeatable feat must pick a different one each time. */
	spell_choice_lists: optStr,
	/** Which abilities may cast the spells this feat teaches, as a comma list (`int,wis,cha`) or
	 *  `any` — the same grammar `ability_choice` uses. The pick drives this profile's save DC and
	 *  attack. */
	spell_choice_ability: optStr,
	/** Which of the spells this feat teaches it casts as rituals (`RITUAL_SOURCE`); blank = none. A
	 *  feat is a caster profile of its own, so it answers for its own spells the way a class does
	 *  for its. */
	ritual_source: RitualSourceColumn,
});
