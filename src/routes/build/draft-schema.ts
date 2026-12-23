/*
 * Reading a draft back from disk. The file is the user's to edit and an older Charnik may have written
 * it, so it is parsed, never cast.
 */
import { z } from 'zod';
import { DEFAULT_SYSTEM } from '#lib/rules/pipeline.ts';
import {
	abilityScores,
	ABILITIES,
	SHORT_REST_MODES,
	ruleOverridesSchema,
	SYSTEMS,
	inventoryEntry,
} from '#lib/character/schema.ts';
import { KIT_SOURCES } from '#lib/content/starting-equipment.ts';
import {
	baseAbilities,
	BOOST_SHAPES,
	MAX_CHARACTER_LEVEL,
	STAT_METHODS,
} from '#lib/build/rules.ts';
import { ASI_SHAPES, newClassRow, adoptRowIds, type DraftState, blankDraft } from './draft';

/**
 * A draft as it comes back off disk.
 *
 * The file is the user's own unfinished work: hand-editable, and written by whatever version of
 * Charnik they had when they left it. So it is PARSED, never cast. Every field falls back to the
 * blank draft's value, which is what lets a draft saved before a field existed still open — the
 * alternative is the first `.reduce` or `.length` on `undefined` taking the page down at render,
 * with no way back to the work.
 *
 * Fallbacks are FUNCTIONS, not values: a shared `[]` or `{}` would be handed to every draft that
 * needed one, and the slot maps are edited in place.
 */
/** The four per-slot maps, shared with the class stash — which holds the same maps re-keyed by level,
 *  and is read back off the same file. */
export const slotMapSchemas = {
	feats: z.record(z.string(), z.string()),
	asi: z.record(
		z.string(),
		z.object({ shape: z.enum(ASI_SHAPES), picks: z.array(z.enum(ABILITIES)) }),
	),
	ability: z.record(z.string(), z.enum(ABILITIES)),
	skills: z.record(z.string(), z.array(z.string())),
	spells: z.record(
		z.string(),
		z.object({
			list: z.string(),
			ability: z.enum(ABILITIES),
			spells: z.array(z.string()).optional(),
		}),
	),
} as const;

export const spellbookDraftSchema = z
	.record(
		z.string(),
		z.object({
			caster: z.string().min(1),
			prepared: z.boolean(),
			copied: z.literal(true).optional(),
		}),
	)
	.catch(() => ({}));

const draftStateSchema: z.ZodType<DraftState> = z.object({
	name: z.string().catch(''),
	photo: z.string().nullable().catch(null),
	system: z.enum(SYSTEMS).catch(DEFAULT_SYSTEM),
	strict: z.boolean().catch(true),
	ruleOverrides: ruleOverridesSchema,
	shortRestMode: z.enum(SHORT_REST_MODES).catch('half'),
	speciesId: z.string().nullable().catch(null),
	speciesOptionId: z.string().nullable().catch(null),
	speciesSpellAbility: z.enum(ABILITIES).nullable().catch(null),
	speciesCantrip: z.string().nullable().catch(null),
	speciesBoostPicks: z.array(z.enum(ABILITIES)).catch(() => []),
	speciesSkills: z.array(z.string()).catch(() => []),
	backgroundId: z.string().nullable().catch(null),
	classes: z
		.array(
			z.object({
				rowId: z.string().catch(''),
				classId: z.string().nullable().catch(null),
				subclassId: z.string().nullable().catch(null),
				level: z.number().int().min(1).max(MAX_CHARACTER_LEVEL).catch(1),
			}),
		)
		.catch(() => [newClassRow()]),
	method: z.enum(STAT_METHODS).catch('point_buy'),
	abilities: abilityScores.catch(() => baseAbilities()),
	arrayPick: z.partialRecord(z.enum(ABILITIES), z.number().int()).catch(() => ({})),
	boostShape: z.enum(BOOST_SHAPES).catch('2-1'),
	boostPicks: z.array(z.enum(ABILITIES)).catch(() => []),
	skills: z.array(z.string()).catch(() => []),
	expertise: z.array(z.string()).catch(() => []),
	masteries: z.array(z.string()).catch(() => []),
	forms: z.record(z.string(), z.array(z.string())).catch(() => ({})),
	options: z.record(z.string(), z.array(z.string())).catch(() => ({})),
	selectedLanguages: z.array(z.string()).catch(() => []),
	droppedLanguages: z.array(z.string()).catch(() => []),
	selectedTools: z.array(z.string()).catch(() => []),
	classToolPicks: z.record(z.string(), z.array(z.string())).catch(() => ({})),
	customLanguages: z.array(z.string()).catch(() => []),
	customTools: z.array(z.string()).catch(() => []),
	slotFeats: slotMapSchemas.feats.catch(() => ({})),
	slotAsi: slotMapSchemas.asi.catch(() => ({})),
	slotFeatAbility: slotMapSchemas.ability.catch(() => ({})),
	slotFeatSkills: slotMapSchemas.skills.catch(() => ({})),
	slotFeatSpells: slotMapSchemas.spells.catch(() => ({})),
	selectedSpells: z.array(z.string()).catch(() => []),
	spellbook: spellbookDraftSchema,
	// the character's own row, whole: a row cut down to the four fields a mundane item has would
	// resume a draft without the base, the bonus and the choice the player had answered
	inventory: z.array(inventoryEntry).catch(() => []),
	startingKits: z
		.partialRecord(
			z.enum(KIT_SOURCES),
			z.object({
				picks: z.array(z.number().int().min(0)),
				asks: z.record(z.string(), z.string()),
				granted: z.record(z.string(), z.string()),
			}),
		)
		.catch(() => ({})),
	notes: z.string().catch(''),
});

/** Read a stored draft. Anything unrecognisable in place of the whole object is a blank draft — the
 *  record was already dropped by the repository if it would not even parse as JSON. */
export function parseDraftState(value: unknown): DraftState {
	const parsed = draftStateSchema.safeParse(value);
	if (!parsed.success) return blankDraft();
	adoptRowIds(parsed.data.classes, parsed.data); // a draft saved when slot keys named a row index
	return parsed.data;
}
