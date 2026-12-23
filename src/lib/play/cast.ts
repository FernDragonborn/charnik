/*
 * Casting a spell, as an action: what pays for it (a slot, a pool, or nothing), the turn slot its
 * casting time costs, the concentration it takes, and the effect the spell's own tokens leave on the
 * character. All of it or none of it.
 *
 * The cast's ROLLS — a spell attack, its damage, a heal — are asked of the host: they are the
 * player's to build, and nothing they come to lands in play-state.
 */
import { tokensOf } from '#lib/content/loader.ts';
import { localizedName } from '#lib/content/detail.ts';
import { pactPool, PACT_SLOT_KEY } from '#lib/rules/spellcasting.ts';
import { spellEntries } from '#lib/character/spellcasting.ts';
import { canCastAsRitual } from '#lib/character/spell-attribution.ts';
import type { Character } from '#lib/character/schema.ts';
import type { CharacterSheet } from '#lib/character/derive.ts';
import type { SaidText } from '#lib/util/say.ts';
import { casterForSpell } from '#lib/combat/spells.ts';
import {
	PLAY_REQUEST,
	quietly,
	type PlayContext,
	type PlayNotice,
	type PlayOutcome,
} from './outcome';
import { settled } from './settle';
import { refusal, payForCast, poolCast, innateNeedsPool } from './cast-payment';
import {
	upcastAt,
	type CastSpell,
	weaponFor,
	isMoved,
	takeConcentration,
	leaveSpellEffect,
} from './cast-effect';

/** How a cast is asked for. */
export interface CastIntent {
	spell: string;
	/** Cast as a ritual — honoured only where the class it is cast as may. */
	ritual?: boolean;
	/** The slot level chosen. Honoured or refused, never shifted down. */
	slot?: number;
	/** A pool that pays instead of a slot ("cast it once without a slot"). */
	pool?: string;
	/** Pay with a Pact Magic slot — a Warlock multiclass's choice beside its leveled slots. */
	pact?: boolean;
	/** The weapon a magic-weapon buff lands on: its id, or `null` once it is settled there is none.
	 *  Absent means not asked yet. */
	weapon?: string | null;
	/** Cast out of an item that has already been paid (`cast:` in an item's act): at this level, and
	 *  at the item's own save DC when it states one. No slot, no list, no preparation is asked. */
	item?: { level: number; dc?: number };
}

/** The slot LEVEL a cast resolves at: a pact slot casts at the pool's level, a leveled slot at its
 *  own, and a cast that spends none (cantrip, ritual, a pool) at the spell's base level. */
function castSlotLevel(sheet: CharacterSheet, slot: string | null, baseLevel: number): number {
	if (slot === PACT_SLOT_KEY) return pactPool(sheet.spellcasting.pools)?.spellLevel ?? baseLevel;
	return slot != null ? Number(slot) : baseLevel;
}

export function spellcastingBlock(sheet: CharacterSheet): SaidText | null {
	const state = sheet.facts.spellcastingBlocks[0];
	if (state) return { key: 'combat.spells.stateBlocked', values: { source: state.source } };
	const armor = sheet.spellcasting.armorBlock;
	if (armor) return { key: 'combat.spells.castingBlocked', values: { armor: armor.source } };
	const form = sheet.spellcasting.formBlock;
	return form ? { key: 'combat.spells.formBlocked', values: { form: form.source } } : null;
}

/** Is it cast as a ritual, and if not, is it a book spell this character has not prepared? */
function castManner(
	character: Character,
	sheet: CharacterSheet,
	spell: CastSpell,
	intent: CastIntent,
): { ritual: boolean; isUnprepared: boolean } {
	const caster = casterForSpell(sheet, intent.spell);
	const entry = spellEntries(character, sheet).find((known) => known.spell === intent.spell);
	const isPrepared = !!entry && (entry.prepared || entry.alwaysPrepared);
	const ritual =
		intent.ritual === true &&
		canCastAsRitual(caster, {
			ref: intent.spell,
			ritual: spell.data.ritual ?? false,
			isPrepared,
		});
	const isBookSpell = !!caster?.spellbook && spell.subject.level > 0 && !!(entry || intent.ritual);
	return { ritual, isUnprepared: isBookSpell && !ritual && !isPrepared };
}

/** Why a cast paid with a slot, or with nothing, may not be made. An item's cast and a pool's ask for no
 *  list and no preparation. */
function mannerRefusal(
	character: Character,
	sheet: CharacterSheet,
	spell: CastSpell,
	manner: { ritual: boolean; isUnprepared: boolean },
): SaidText | null {
	if (manner.isUnprepared) return { key: 'combat.notice.bookSpellUnprepared' };
	if (!manner.ritual && innateNeedsPool(character, sheet, spell))
		return { key: 'combat.notice.innateCastNeedsPool' };
	return null;
}

/** A paid cast lands: its concentration, its effect, and the rolls asked of the host. */
function landCast(
	{ paid, slot }: { paid: PlayOutcome; slot: string | null },
	spell: CastSpell,
	how: { intent: CastIntent; ritual: boolean; weapon: string | null; freeCastLevel: number },
	ctx: PlayContext,
): PlayOutcome {
	const { intent, ritual, weapon, freeCastLevel } = how;
	const caster = paid.character;
	const sheet = ctx.derive(caster);
	const slotLevel = Math.max(freeCastLevel, castSlotLevel(sheet, slot, spell.subject.level));
	const notices: PlayNotice[] = [];
	const concentrating = takeConcentration(caster.play, sheet, spell, notices);
	const upcast = upcastAt(sheet, spell.subject, slotLevel, intent.pool);
	const play = leaveSpellEffect(concentrating, spell, { upcast, weapon }, notices);
	const dc = intent.item?.dc;
	return settled(
		{
			...paid,
			character: { ...caster, play },
			notices: [...paid.notices, ...notices],
			// the one cast that costs the player a spell already running: it can be taken back whole
			...(notices.some(isMoved) ? { undoable: true as const } : {}),
			asks: [
				{
					kind: PLAY_REQUEST.cast,
					spell: intent.spell,
					ritual,
					slotLevel,
					...(dc === undefined ? {} : { dc }),
				},
			],
		},
		ctx,
	);
}

/**
 * Cast a spell. Which weapon a buff lands on is asked first, and nothing is paid until it is
 * answered; then the cast is paid for whole or refused whole; then it takes concentration and leaves
 * its effect; and its rolls are asked of the host.
 */
export function castSpell(character: Character, intent: CastIntent, ctx: PlayContext): PlayOutcome {
	const row = ctx.graph.get(intent.spell);
	if (row?.type !== 'spell') return refusal(character);
	const sheet = ctx.derive(character);
	const blocked = spellcastingBlock(sheet);
	if (blocked) return refusal(character, { text: blocked });
	const viaPool = intent.item ? {} : poolCast(character, { sheet, row, intent, ctx });
	if ('halt' in viaPool) return viaPool.halt;
	const spell: CastSpell = {
		subject: { ref: intent.spell, level: row.data.level, upcast: row.data.upcast ?? '' },
		data: row.data,
		tokens: tokensOf(row),
		name: localizedName(row, ctx.locale),
	};
	const manner = castManner(character, sheet, spell, intent);
	const refused =
		intent.item || intent.pool ? null : mannerRefusal(character, sheet, spell, manner);
	if (refused) return refusal(character, { text: refused });
	const weapon = weaponFor(character, spell, intent, ctx);
	if (weapon === undefined)
		return { ...quietly(character), asks: [{ kind: PLAY_REQUEST.weapon, spell: intent.spell }] };
	const { ritual } = manner;
	const payment = intent.item
		? { paid: quietly(character), slot: null }
		: payForCast(character, spell, { ...intent, ritual }, ctx);
	if (payment.paid.refused) return payment.paid;
	const freeCastLevel = intent.item?.level ?? viaPool.freeCastLevel ?? 0;
	return landCast(payment, spell, { intent, ritual, weapon, freeCastLevel }, ctx);
}
