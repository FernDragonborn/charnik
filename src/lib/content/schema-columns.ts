/*
 * The columns content types share: the identity every row carries, and the closed vocabularies as cells.
 */
import { z } from 'zod';
import { blankToUndef, optStr, reqStr, idField, systemsField, effectsField } from './schema-cells';
import { SIZES, ABILITY_IDS as ABILITIES } from '../rules/core';
import {
	HIT_DICE,
	CASTER_TYPES,
	CASTER_SHARES,
	PREPARE_STYLES,
	RITUAL_SOURCES,
	SCHOOLS,
	RESOLUTIONS,
	ITEM_CATEGORIES,
	RARITIES,
} from './content-vocabulary';

/** Fields every content row carries. Spread into each type via `.extend`. `systems` and `source` are
 *  OPTIONAL on the row because they are normally declared once in the file's `#content-*:` header and
 *  stamped onto every row by the loader; a per-row column is only a legacy fallback (validated when
 *  present — a bad `systems` value still errors). */
const base = {
	id: idField,
	systems: systemsField.optional(),
	source: optStr,
	name_en: reqStr,
	name_uk: optStr,
	text_en: optStr,
	text_uk: optStr,
	effects: effectsField,
};

export const baseRow = z.object(base);

export const Size = z.enum(SIZES);
export const Ability = z.enum(ABILITIES);
export const HitDie = z.enum(HIT_DICE);
export const CasterType = z.enum(CASTER_TYPES);
/** Multiclass caster-level contribution + rounding, as DATA (so e.g. Artificer's half-rounds-up
 *  is a column value, never a hardcoded class name). full=×1, half=⌊/2⌋, half-up=⌈/2⌉,
 *  third=⌊/3⌋, none=0 (pact contributes nothing to the shared pool). */
export const CasterShare = z.enum(CASTER_SHARES);
export const PrepareStyle = z.enum(PREPARE_STYLES);
export const RitualSourceColumn = z.preprocess(blankToUndef, z.enum(RITUAL_SOURCES).optional());
export const School = z.enum(SCHOOLS);
/** How a spell/attack resolves against a target. */
export const Resolution = z.enum(RESOLUTIONS);
export const ItemCategory = z.enum(ITEM_CATEGORIES);
export const Rarity = z.enum(RARITIES);
/** Named, but carries no effect tokens of its own. `effects` rides on `base` for the ARTICLE types,
 *  where a row's own tokens are how it acts on a sheet; on these two the column would be inert AND
 *  inviting — the tokens that matter already live on the class feature / item that grants the pool
 *  (`grant_resource:…`) or on the option's `action`, so a token typed here would lint like a real one
 *  in content-health and then fold onto nothing. Omitted so the authoring form never offers it. */
export const namedRow = baseRow.omit({ effects: true });
