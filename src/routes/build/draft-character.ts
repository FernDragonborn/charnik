/*
 * The character a draft amounts to: every pick from the subsystems of the builder, folded into the one
 * record the sheet is derived from and the save writes.
 */
import { t } from '#lib/i18n/index.ts';
import type { Character } from '#lib/character/schema.ts';
import { assembleCharacter } from '#lib/character/assemble.ts';
import { slugify } from '#lib/util/slug.ts';
import { copyPicks } from './draft';
import { rowOfType } from './rows';
import type { BuildVM } from './build-view-model.svelte';

/** The id a character with no usable name gets. Not copy — an id, and one the user never reads. */
export const FALLBACK_SLUG = 'hero';

type DraftHost = Pick<
	BuildVM,
	| 'abilities'
	| 'classRow'
	| 'draft'
	| 'edit'
	| 'feats'
	| 'graph'
	| 'kit'
	| 'masteryPicks'
	| 'optionPicks'
	| 'origin'
	| 'skillPicks'
	| 'tools'
>;

/**
 * A spell the character ALREADY had keeps the flags it had: unpreparing one is the player's
 * decision and an always-prepared domain spell is the class's, and recomputing both from the level
 * re-prepared what they put away and demoted what they never chose — which also moved the prepared
 * tally against `preparedCap`. The default is for a NEWLY picked spell only: cantrips are always-
 * prepared, leveled spells start prepared (tweak in the Spellbook).
 */
const spellsOfDraft = (
	host: Pick<DraftHost, 'draft' | 'edit' | 'graph'>,
): Character['build']['spells'] =>
	host.draft.selectedSpells.flatMap<Character['build']['spells'][number]>((ref) => {
		const had = host.edit?.spellFlags.get(ref);
		const book = host.draft.spellbook[ref];
		if (book) {
			const held = host.draft.classes.some(
				({ classId, subclassId }) => classId === book.caster || subclassId === book.caster,
			);
			if (!held) return [];
			const { prepared, ...spellbook } = book;
			return [{ spell: ref, prepared, alwaysPrepared: had?.alwaysPrepared ?? false, spellbook }];
		}
		if (had) return [{ spell: ref, ...had }];
		const lvl = Number(rowOfType(host.graph?.get(ref), 'spell')?.data.level ?? 0);
		return [{ spell: ref, prepared: lvl > 0, alwaysPrepared: lvl === 0 }];
	});

/** Whose character this is: an edit keeps the saved one's id, play and layout, a new one gets an id
 *  from its name. */
const envelopeOf = (host: Pick<DraftHost, 'draft' | 'edit' | 'kit'>) => ({
	id: host.edit?.id ?? (slugify(host.draft.name) || FALLBACK_SLUG),
	system: host.draft.system,
	strict: host.draft.strict,
	ruleOverrides: host.draft.ruleOverrides,
	shortRestMode: host.draft.shortRestMode,
	play: host.edit?.play ?? null,
	startingCoins: host.kit.coins,
	ui: host.edit?.ui ?? null,
});

export function characterOfDraft(host: DraftHost): Character {
	// carried over from a loaded character (level-up), else the auto origin feat
	const { originFeatRef } = host.feats;
	const carriedFeats = host.edit?.feats ?? (originFeatRef ? [originFeatRef] : []);
	const build = {
		name: host.draft.name || t('build.unnamed'),
		// the file, not the bytes: a portrait picked this session is written when the character gets
		// a folder, and `save` puts its name here (and on the draft) once it has one
		photo: host.draft.photo ?? undefined,
		species: host.draft.speciesId ?? undefined,
		// only persist the sub-option if it's valid for the chosen species (guards a stale pick)
		speciesOption: host.origin.speciesOptions.some(
			(o) => o.effectiveId === host.draft.speciesOptionId,
		)
			? (host.draft.speciesOptionId ?? undefined)
			: undefined,
		background: host.draft.backgroundId ?? undefined,
		...host.origin.speciesCastingAnswers,
		classes: host.draft.classes.flatMap((c) =>
			c.classId
				? [
						{
							// the row id travels with the row: `slotPicks` is keyed by it, so a level-up
							// that minted fresh ids would restore every slot under a key nothing looks up
							rowId: c.rowId,
							class: c.classId,
							level: c.level,
							subclass: c.subclassId ?? undefined,
						},
					]
				: [],
		),
		abilities: { ...host.draft.abilities },
		// dropped rather than cast: a `Partial` asserted to be total is a lie about the six keys,
		// and only the abilities that were actually boosted belong in the saved record
		abilityBoosts: Object.fromEntries(
			Object.entries(host.abilities.abilityBoosts).flatMap(([ab, n]) => (n ? [[ab, n]] : [])),
		),
		skills: [...new Set([...host.skillPicks.autoSkills, ...host.skillPicks.activeSkills])],
		// §C feat-granted skills (Skilled) kept in their OWN field so the class-skill cap counter isn't
		// inflated on edit; carried verbatim on edit (like abilityBoosts) + new slot picks on top
		featSkills: [
			...new Set([...(host.edit?.featSkills ?? []), ...host.feats.proficiencies.featSkillPicks]),
		],
		// the species' own skill grant, in its own field for the same reason featSkills is in one
		speciesSkills: [...host.skillPicks.speciesSkillPicks],
		// §D: the list + casting ability each spell-teaching feat was answered with. Derived from the
		// slots alone (not carried from the edit like featSkills): a slot that still holds the feat
		// still holds its answer, and one that no longer does has no question to answer.
		featSpells: host.feats.spells.featSpellPicks.map((p) => ({ ...p })),
		expertise: host.draft.expertise.filter((s) => host.skillPicks.isProficient(s)),
		masteries: [...host.masteryPicks.picks],
		// the draft's own picks, untrimmed: what is ELIGIBLE is read off the sheet this character
		// assembles into, and a question about the sheet must not depend on its own answer. The
		// play sheet offers only the picks a level still allows.
		forms: copyPicks(host.draft.forms),
		// a feature's choice, and the option a feat slot took INSTEAD of a feat (Blessed Warrior)
		options: { ...host.optionPicks.picks, ...host.feats.slotOptionPicks },
		saves: host.classRow?.data.saves ?? [],
		// origin feat (auto) + each filled slot that holds a real feat (ASI is not a feat — its
		// ability boost flows through abilityBoosts instead, and an option taken instead of a feat
		// is an option). Every slot, not the class levels': a granted feat is as taken as one bought.
		feats: [...new Set([...carriedFeats, ...host.feats.slotFeatRefs])],
		// persist the per-slot picks so a later level-up restores filled slots (UBUG-13)
		slotPicks: {
			feats: { ...host.draft.slotFeats },
			asi: { ...host.draft.slotAsi },
			featAbility: { ...host.draft.slotFeatAbility },
			featSkills: { ...host.draft.slotFeatSkills },
			featSpells: { ...host.draft.slotFeatSpells },
		},
		languages: [...host.draft.selectedLanguages],
		droppedLanguages: [...host.draft.droppedLanguages],
		tools: [
			...new Set([
				...host.tools.backgroundTools,
				...host.draft.selectedTools,
				...host.feats.proficiencies.featToolPicks,
			]),
		],
		classToolPicks: Object.keys(host.tools.activeClassToolPicks).length
			? host.tools.activeClassToolPicks
			: undefined,
		customLanguages: [...host.draft.customLanguages],
		customTools: [...host.draft.customTools],
		inventory: host.draft.inventory.map((i) => ({ ...i })),
		spells: spellsOfDraft(host),
		notes: host.draft.notes,
	};
	return assembleCharacter(build, envelopeOf(host));
}
