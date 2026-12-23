/*
 * The CSV columns of the lookup tables the engine reads: slots, casting counts, advancement, spell
 * lists. No name and no prose, so none of them is an article.
 */
import { z } from 'zod';
import { optStr, reqStr, optInt, idField, systemsField } from './schema-cells';

// --- Rules / lookup tables (NOT browsable articles: no name_en, minimal identity) ----------

/** Common identity for a lookup/join row: the loader builds `type:source:id` + edition-scopes it, but
 *  carries no name/text/effects. `systems`/`source` are optional (file header stamps them; per-row
 *  column is a legacy fallback). */
const lookupBase = {
	id: idField,
	systems: systemsField.optional(),
	source: optStr,
};

/** Spell-slot progression table, matrix form (row = character level, cols = slots per spell
 *  level). Keyed by an arbitrary `kind` id (SRD ships full/half/third/pact; homebrew ships its
 *  own). A class references it via `slot_table`. */
export const spellSlotsSchema = z.object({
	...lookupBase,
	kind: reqStr,
	level: z.coerce.number().int().min(1).max(20),
	slot_1: optInt,
	slot_2: optInt,
	slot_3: optInt,
	slot_4: optInt,
	slot_5: optInt,
	slot_6: optInt,
	slot_7: optInt,
	slot_8: optInt,
	slot_9: optInt,
});

/** Per-class-level casting counts (linked `class_id`+`level`). `prepared_known` = the size of the
 *  prepared/known set (2024 table count); blank → the rules layer applies a `prepare_style`
 *  formula instead. */
export const classCastingSchema = z.object({
	...lookupBase,
	class_id: reqStr,
	level: z.coerce.number().int().min(1).max(20),
	cantrips_known: optInt,
	prepared_known: optInt,
	/** Cumulative spells added to a spellbook by class levels, before copied spells. */
	spellbook_known: optInt,
});

/** The XP total at which a character reaches a level — one row per level of the edition's
 *  Character Advancement table. Read only where a character tracks experience. */
export const advancementSchema = z.object({
	...lookupBase,
	level: z.coerce.number().int().min(1),
	xp: z.coerce.number().int().min(0),
});

/** Additive class→spell access join (`class_id`,`spell_id`), so a homebrew class grants access to
 *  existing spells without editing the shipped spell rows. Unioned with inline `spells.classes`. */
export const spellListsSchema = z.object({
	...lookupBase,
	class_id: reqStr,
	spell_id: reqStr,
});
