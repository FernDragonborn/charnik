/*
 * What pays for a cast (`cast.ts`): a feature's own pool, a spell slot, a Pact Magic slot, or nothing —
 * and the turn slot the casting time costs. All of it or none of it: a payer that cannot pay refuses
 * before anything is spent.
 */
import type { LoadedRowOf } from '#lib/content/loader.ts';
import { slotToSpend, spendPactSlot, type SlotSpend } from '#lib/rules/spellcasting.ts';
import { canCastWithSlots } from '#lib/character/spell-attribution.ts';
import type { Character } from '#lib/character/schema.ts';
import type { CharacterSheet } from '#lib/character/derive.ts';
import type { ResourceDef } from '#lib/effects/facts.ts';
import type { SaidText } from '#lib/util/say.ts';
import type { ActionSlot } from '#lib/combat/helpers.ts';
import { castingIcon } from '#lib/combat/spells.ts';
import { chain, quietly, type PlayContext, type PlayNotice, type PlayOutcome } from './outcome';
import { resourceSpent, useResource } from './resources';
import { spendTurnSlot } from './turn';
import type { CastIntent } from './cast';
import type { CastSpell } from './cast-effect';

const TURN_SLOT_OF: Record<string, ActionSlot> = { react: 'reaction', bonus: 'bonus' };

export const refusal = (character: Character, ...notices: PlayNotice[]): PlayOutcome => ({
	...quietly(character),
	refused: true,
	notices,
});

function poolSelector(pool: ResourceDef, spell: { ref: string; id: string }) {
	return pool.spell?.split(',').find((selector) => {
		const name = selector.split('@')[0];
		return name === spell.ref || name === spell.id;
	});
}

export const poolAllowsSpell = (pool: ResourceDef, spell: { ref: string; id: string }): boolean =>
	poolSelector(pool, spell) !== undefined;

export const poolCastLevel = (
	pool: ResourceDef,
	spell: { ref: string; id: string },
): number | undefined => {
	const level = Number(poolSelector(pool, spell)?.split('@')[1]);
	return Number.isInteger(level) && level > 0 ? level : undefined;
};

/** The slot a cast takes when no pool pays for it: a Pact Magic slot when the player chose one, else
 *  the lowest leveled slot that fits or the one they picked. */
function reserveSlot(
	level: number,
	pools: CharacterSheet['spellcasting']['pools'],
	character: Character,
	{ chosen, pact }: { chosen: number | undefined; pact: boolean | undefined },
): SlotSpend {
	const spent = character.play.spellSlotsSpent;
	if (!pact) return slotToSpend(level, pools, spent, chosen);
	return spendPactSlot(level, pools, spent) ?? { block: { key: 'combat.slotRefusal.pactNone' } };
}

/** What pays for a cast: a pool, a slot reserved, or neither (a cantrip, a ritual); or why none can. */
function castPayer(
	character: Character,
	sheet: CharacterSheet,
	spell: CastSpell,
	how: {
		named: ResourceDef | undefined;
		chosen: number | undefined;
		pact: boolean | undefined;
		ritual: boolean;
		allows: (r: ResourceDef) => boolean;
	},
): { pool: ResourceDef | undefined; reserved: { key: string } | null } | { block: SaidText } {
	const { named, chosen, pact, ritual, allows } = how;
	const ownUses =
		named ??
		(chosen === undefined && !pact && !ritual
			? usesLeftFor(character, sheet, spell, allows)
			: undefined);
	const reserved =
		ownUses || ritual
			? null
			: reserveSlot(spell.subject.level, sheet.spellcasting.pools, character, { chosen, pact });
	if (reserved && 'block' in reserved) return { block: reserved.block };
	// with no slot to take it, a leveled spell is paid from the pool linked to it, spent or not — a
	// spent one then says so as a use of the resource would
	const pool =
		ownUses ??
		(!reserved && !ritual && spell.subject.level > 0 ? sheet.resources.find(allows) : undefined);
	return { pool, reserved };
}

/**
 * A spell a feature lets you cast from its own uses (a Tiefling's Hellish Rebuke, Magic Initiate),
 * while one is left: those pay first — the cast the feature exists for, and the one the row offers.
 * A slot pays only when the player chose one, or once those uses are gone.
 */
function usesLeftFor(
	character: Character,
	sheet: CharacterSheet,
	spell: CastSpell,
	allows: (r: ResourceDef) => boolean,
): ResourceDef | undefined {
	if (spell.subject.level === 0) return undefined;
	return sheet.resources.find((r) => allows(r) && resourceSpent(character, sheet, r.id) < r.max);
}

/**
 * Pay for a cast, all of it or none: the pool or the slot, and the turn slot the casting time
 * costs. `slot` is the slot key that was spent — `null` for a cast that spends none (a cantrip, a
 * ritual, a pool).
 */
export function payForCast(
	character: Character,
	spell: CastSpell,
	{
		pool: poolId,
		slot: chosen,
		pact,
		ritual,
	}: { pool?: string; slot?: number; pact?: boolean; ritual: boolean },
	ctx: PlayContext,
): { paid: PlayOutcome; slot: string | null } {
	const sheet = ctx.derive(character);
	const none = (paid: PlayOutcome) => ({ paid, slot: null });
	const allows = (r: ResourceDef) =>
		poolAllowsSpell(r, { ref: spell.subject.ref, id: spell.data.id });
	const named = poolId ? sheet.resources.find((r) => r.id === poolId) : undefined;
	// a pool this character does not have must not cast for free
	if (poolId && (!named || !allows(named)))
		return none(refusal(character, { text: { key: 'combat.notice.poolCannotCast' } }));
	const payer = castPayer(character, sheet, spell, { named, chosen, pact, ritual, allows });
	if ('block' in payer) return none(refusal(character, { text: payer.block }));
	const { pool, reserved } = payer;
	if (pool && resourceSpent(character, sheet, pool.id) >= pool.max)
		return none(useResource(character, pool, ctx));
	const slot = reserved?.key ?? null;
	const turnSlot = TURN_SLOT_OF[castingIcon(spell.data.casting_time ?? '')] ?? 'action';
	// a ritual takes ten minutes longer than the spell, so it is no part of a combat turn (SRD 5.2.1)
	const turn = ritual ? quietly(character) : spendTurnSlot(character, { slot: turnSlot }, ctx);
	const paid = chain(turn, (charged) => {
		if (pool) return useResource(charged, pool, ctx);
		if (!slot) return quietly(charged);
		const spent = charged.play.spellSlotsSpent;
		const spellSlotsSpent = { ...spent, [slot]: (spent[slot] ?? 0) + 1 };
		return quietly({ ...charged, play: { ...charged.play, spellSlotsSpent } });
	});
	return { paid, slot };
}

/** A cast paid from a feature's pool: the pool must name the spell and have a use left — a spent one
 *  says so as a use of the resource would — and it may fix the level the spell is cast at. */
export function poolCast(
	character: Character,
	{
		sheet,
		row,
		intent,
		ctx,
	}: { sheet: CharacterSheet; row: LoadedRowOf<'spell'>; intent: CastIntent; ctx: PlayContext },
): { halt: PlayOutcome } | { freeCastLevel?: number } {
	if (!intent.pool) return {};
	const pool = sheet.resources.find((entry) => entry.id === intent.pool);
	const spell = { ref: row.effectiveId, id: row.id };
	if (!pool || !poolAllowsSpell(pool, spell) || row.data.level === 0)
		return { halt: refusal(character, { text: { key: 'combat.notice.poolCannotCast' } }) };
	if (resourceSpent(character, sheet, pool.id) >= pool.max)
		return { halt: useResource(character, pool, ctx) };
	const level = poolCastLevel(pool, spell);
	return level === undefined ? {} : { freeCastLevel: level };
}

/** A leveled spell an origin teaches (a lineage's) is cast from its own pool unless this character
 *  may pay for it with a slot they have. */
export function innateNeedsPool(
	character: Character,
	sheet: CharacterSheet,
	spell: CastSpell,
): boolean {
	const innate = sheet.spellcasting.classes.some(
		(profile) => profile.innate && profile.grantedSpells.includes(spell.subject.ref),
	);
	return (
		innate &&
		spell.subject.level > 0 &&
		(!canCastWithSlots(character, sheet, spell.subject.ref) ||
			!sheet.spellcasting.pools.some((entry) => entry.spellLevel))
	);
}
