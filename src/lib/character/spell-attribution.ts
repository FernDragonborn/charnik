/*
 * Which class a spell on the sheet belongs to, and what that class allows it: whose DC it is cast with,
 * whether it may be a ritual, whether it may spend slots. One attribution rule for the play sheet and the
 * builder.
 */
import { RITUAL_SOURCE, type RitualSource } from '../content/schemas';
import type { Character } from './schema';
import type { SpellbookCopyRate } from './spellbook';
import type { Ability } from '../rules/core';
import type { Computed } from '../rules/pipeline';
import type { SpellbookGrant } from '../rules/spellcasting';

export interface SpellcastingClass {
	classId: string;
	classEffectiveId: string;
	className: string;
	ability: Ability;
	saveDC: Computed;
	attack: Computed;
	prepareStyle: 'prepared' | 'known';
	cantripCap: number;
	preparedCap: number;
	/** Highest spell level this class can learn/prepare (its own table's max). */
	maxSpellLevel: number;
	/** Spell effectiveIds this class can pick (the access map). */
	accessSpellIds: string[];
	isPact: boolean;
	/** Which of this class's spells it casts as rituals, or `null` when it has no ritual casting. Per
	 *  CLASS, because a ritual is cast as the class the spell is cast as: a wizard's spellbook does
	 *  not make a sorcerer's spell a ritual. */
	ritualSource: RitualSource | null;
	/** Spell effectiveIds a feature keeps always prepared for this class (Domain, Oath, Patron
	 *  spells) — never counted against its prepared or known number, and on its list either way. */
	grantedSpells: string[];
	chosenSpells?: string[];
	spellbook?: {
		grants: SpellbookGrant[];
		entries: Character['build']['spells'];
		copyRates: SpellbookCopyRate[];
	};
	innate?: { pools: string[]; slotPolicy: 'shared' | 'resource_only' };
}

/**
 * May this spell be cast as a ritual by the class it is cast AS? The spell must carry the ritual tag
 * and the class must have ritual casting; then `prepared` asks for it to be prepared (a known
 * caster's known spells are), and `spellbook` asks for nothing more — every spell on the sheet under
 * that class is in its book.
 */
export function canCastAsRitual(
	caster: Pick<SpellcastingClass, 'ritualSource' | 'spellbook'> | undefined,
	spell: { ritual: boolean; isPrepared: boolean; ref?: string },
): boolean {
	if (!spell.ritual || !caster?.ritualSource) return false;
	if (caster.ritualSource !== RITUAL_SOURCE.spellbook) return spell.isPrepared;
	return caster.spellbook?.entries.some((entry) => entry.spell === spell.ref) ?? true;
}

/** The caster class a spell is cast AS — whose DC / attack / ability are actually used (RAW: a
 *  multiclass caster has one profile PER class, not a shared DC — A18). Picks the caster class whose
 *  spell list grants the spell; on an overlap (a spell on two class lists) the higher save DC wins;
 *  falls back to the first caster class when no list matches. THE single attribution rule shared by
 *  the play sheet (prepared tallies, cast) AND the build spell picker (RV1) — so a dual-list spell
 *  counts the SAME way at build time and play time. Takes only the caster profiles (structural, no
 *  `CharacterSheet` dependency, so it lives here in the spellcasting core). */
export function casterForSpell(
	sheet: { spellcasting: { classes: readonly SpellcastingClass[] } } | null,
	spellRef: string,
	pool?: string,
): SpellcastingClass | undefined {
	const classes = sheet?.spellcasting.classes ?? [];
	const innate =
		pool &&
		classes.find(
			(entry) => entry.innate?.pools.includes(pool) && entry.grantedSpells.includes(spellRef),
		);
	if (innate) return innate;
	const bookOwner = classes.find((caster) =>
		caster.spellbook?.entries.some((entry) => entry.spell === spellRef),
	);
	if (bookOwner) return bookOwner;
	const owning = classes.filter((c) => (c.chosenSpells ?? c.accessSpellIds).includes(spellRef));
	return (owning.length ? owning : classes).reduce<SpellcastingClass | undefined>(
		(best, c) => (!best || c.saveDC.value > best.saveDC.value ? c : best),
		undefined,
	);
}

export function canCastWithSlots(
	character: Character,
	sheet: { spellcasting: { classes: readonly SpellcastingClass[] } } | null,
	spellRef: string,
): boolean {
	const profiles = sheet?.spellcasting.classes ?? [];
	const limited = profiles.some(
		(entry) =>
			entry.innate?.slotPolicy === 'resource_only' && entry.grantedSpells.includes(spellRef),
	);
	return (
		!limited ||
		character.build.spells.some((entry) => entry.spell === spellRef) ||
		profiles.some(
			(entry) =>
				entry.innate?.slotPolicy !== 'resource_only' && entry.grantedSpells.includes(spellRef),
		)
	);
}
