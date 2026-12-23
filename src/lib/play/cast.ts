/*
 * Casting a spell, as an action: what pays for it (a slot, a pool, or nothing), the turn slot its
 * casting time costs, the concentration it takes, and the effect the spell's own tokens leave on the
 * character. All of it or none of it.
 *
 * The cast's ROLLS — a spell attack, its damage, a heal — are asked of the host: they are the
 * player's to build, and nothing they come to lands in play-state.
 */
import { tokensOf, type LoadedRowOf } from '#lib/content/loader.ts';
import { localizedName } from '#lib/content/detail.ts';
import {
	pactPool,
	slotToSpend,
	spendPactSlot,
	PACT_SLOT_KEY,
	type SlotSpend,
} from '#lib/rules/spellcasting.ts';
import { withCastSlot, withSpellcastingMod } from '#lib/effects/context.ts';
import { evalUpcast } from '#lib/effects/upcast.ts';
import { canCastAsRitual, canCastWithSlots, spellEntries } from '#lib/character/spellcasting.ts';
import type { Character, CharacterPlay } from '#lib/character/schema.ts';
import type { CharacterSheet } from '#lib/character/derive.ts';
import type { ResourceDef } from '#lib/effects/facts.ts';
import type { SaidText } from '#lib/util/say.ts';
import { UNARMED_STRIKE_ID, type ActionSlot, type Attack } from '#lib/combat/helpers.ts';
import { durationToRounds } from '#lib/combat/effects-view.ts';
import { sheetAttacks } from '#lib/combat/form-attacks.ts';
import { casterForSpell, castingIcon, enhancementTokens } from '#lib/combat/spells.ts';
import { endConcentration } from './concentration';
import { effectInstanceOf } from './effects';
import {
	PLAY_REQUEST,
	chain,
	quietly,
	type PlayContext,
	type PlayNotice,
	type PlayOutcome,
} from './outcome';
import { resourceSpent, useResource } from './resources';
import { LOG_KIND } from '#lib/character/log-kind.ts';
import { settled } from './settle';
import { spendTurnSlot } from './turn';

/** What a spell's `upcast` cell is read against: the row's ref, its own level and the cell. */
export interface UpcastSubject {
	ref: string;
	level: number;
	upcast: string;
}

/**
 * A spell's `upcast` cell evaluated at a slot level — the ONE place the cast's context is built, so
 * the damage, duration, hit-point and count readers all see the same evaluation. The sheet's
 * post-derive context is wrapped with the cast-only `{slot, spell_level}`, and `spellcasting_mod` is
 * re-pointed at the class the spell is cast AS, so a multiclass sheet scales by the right ability.
 * Empty when the spell states no upcast. It is a spell's own mechanic, not an effect layer, so it is
 * not gated on effects-auto.
 */
export function upcastAt(
	sheet: CharacterSheet,
	spell: UpcastSubject,
	slotLevel: number,
	pool?: string,
): ReturnType<typeof evalUpcast> {
	const base = sheet.castCtx;
	if (!spell.upcast || !base) return [];
	const withSlot = withCastSlot(base, slotLevel, spell.level);
	const caster = casterForSpell(sheet, spell.ref, pool);
	return evalUpcast(
		spell.upcast,
		caster ? withSpellcastingMod(withSlot, sheet.abilities[caster.ability]?.mod ?? 0) : withSlot,
	);
}

/** The summed flat value of one upcast kind at a slot (`hp_max`, `temp_hp`, `enhancement`). */
const upcastFlat = (results: ReturnType<typeof evalUpcast>, kind: string): number =>
	results.reduce((sum, res) => sum + ('error' in res || res.kind !== kind ? 0 : res.flat), 0);

/** What a magic-weapon buff can be laid on: each weapon the character attacks with, once. Magic
 *  weapons are not filtered out — the rule is the player's to apply, and the app cannot tell. */
export function enchantableWeapons(attacks: readonly Attack[]): Attack[] {
	const seen = new Set<string>();
	return attacks.filter((attack) => {
		if (attack.id === UNARMED_STRIKE_ID || seen.has(attack.id)) return false;
		seen.add(attack.id);
		return true;
	});
}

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

const TURN_SLOT_OF: Record<string, ActionSlot> = { react: 'reaction', bonus: 'bonus' };

/** The slot LEVEL a cast resolves at: a pact slot casts at the pool's level, a leveled slot at its
 *  own, and a cast that spends none (cantrip, ritual, a pool) at the spell's base level. */
function castSlotLevel(sheet: CharacterSheet, slot: string | null, baseLevel: number): number {
	if (slot === PACT_SLOT_KEY) return pactPool(sheet.spellcasting.pools)?.spellLevel ?? baseLevel;
	return slot != null ? Number(slot) : baseLevel;
}

const refusal = (character: Character, ...notices: PlayNotice[]): PlayOutcome => ({
	...quietly(character),
	refused: true,
	notices,
});

export function spellcastingBlock(sheet: CharacterSheet): SaidText | null {
	const state = sheet.facts.spellcastingBlocks[0];
	if (state) return { key: 'combat.spells.stateBlocked', values: { source: state.source } };
	const armor = sheet.spellcasting.armorBlock;
	if (armor) return { key: 'combat.spells.castingBlocked', values: { armor: armor.source } };
	const form = sheet.spellcasting.formBlock;
	return form ? { key: 'combat.spells.formBlocked', values: { form: form.source } } : null;
}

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

/** A spell as a cast reads it: its row, what its upcast is read against, and its name. */
interface CastSpell {
	subject: UpcastSubject;
	data: LoadedRowOf<'spell'>['data'];
	tokens: string[];
	name: string;
}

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

/**
 * The weapon a magic-weapon buff lands on, settled BEFORE anything is spent: with one weapon there
 * is nothing to ask, with several the answer is `undefined` — ask — and with none it is `null`, and
 * the cast goes ahead and says so. Any other spell lands on none.
 */
function weaponFor(
	character: Character,
	spell: CastSpell,
	intent: CastIntent,
	ctx: PlayContext,
): string | null | undefined {
	if (intent.weapon !== undefined) return intent.weapon;
	const sheet = ctx.derive(character);
	const at = intent.slot ?? spell.subject.level;
	if (upcastFlat(upcastAt(sheet, spell.subject, at), 'enhancement') <= 0) return null;
	const weapons = enchantableWeapons(sheetAttacks(character, sheet, ctx.graph, ctx.locale));
	return weapons.length > 1 ? undefined : (weapons[0]?.id ?? null);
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
function payForCast(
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

const isMoved = (notice: PlayNotice): boolean => notice.kind === LOG_KIND.concentration;

/**
 * A concentration spell becomes the concentration, and the prior spell's effect goes down with it
 * (5e: one at a time) — unless a state forbids concentration (RAW: a Barbarian cannot maintain it
 * while raging), in which case the spell is cast and SAYS it holds none.
 */
function takeConcentration(
	play: CharacterPlay,
	sheet: CharacterSheet,
	spell: CastSpell,
	notices: PlayNotice[],
): CharacterPlay {
	if (!spell.data.concentration) return play;
	if (sheet.facts.breaksConcentration) {
		notices.push({
			text: { key: 'combat.notice.noConcentration', values: { name: spell.name } },
			description: { key: 'combat.notice.noConcentrationBody' },
		});
		return play;
	}
	const { ref } = spell.subject;
	const lost = play.concentration;
	if (!lost || lost === ref) return { ...play, concentration: ref };
	// named, since all the screen shows is one chip in another's place, and the player has to know
	// which spell to stop describing
	notices.push({
		text: { key: 'combat.notice.concentrationMoved' },
		rows: { lost, spell: ref },
		kind: LOG_KIND.concentration,
	});
	return { ...endConcentration(play), concentration: ref };
}

/** The carrier effect's length in rounds; 0 is no clock at all. A `duration` upcast is an ABSOLUTE
 *  total (Hunter's Mark 8 h → 24 h) and wins over the spell's own duration. */
function carrierRounds(spell: CastSpell, upcast: ReturnType<typeof evalUpcast>): number {
	for (const res of upcast) {
		if ('error' in res || res.kind !== 'duration') continue;
		if (res.isInfinite) return 0;
		if (res.flat > 0) return res.flat;
	}
	return durationToRounds(String(spell.data.duration)) ?? 0;
}

/**
 * The effect a cast leaves on the caster: the spell's own tokens, on the clock the spell states.
 * An `hp_max` upcast is ADDED to what the spell grants (Aid's +5 per slot above base); an
 * `enhancement` upcast is the whole bonus, scoped to the one weapon touched (Magic Weapon).
 *
 * A concentration spell gets the effect even with no tokens, because the effect IS its clock —
 * without it Hold Person would hang until a long rest. A re-cast refreshes rather than stacks.
 */
function leaveSpellEffect(
	play: CharacterPlay,
	spell: CastSpell,
	cast: { upcast: ReturnType<typeof evalUpcast>; weapon: string | null },
	notices: PlayNotice[],
): CharacterPlay {
	for (const res of cast.upcast)
		if ('error' in res && /^(hp_max|enhancement)/.test(res.raw))
			notices.push({ text: { key: 'combat.notice.upcastUnknown' }, description: res.error });
	const hpMax = upcastFlat(cast.upcast, 'hp_max');
	const enhance = upcastFlat(cast.upcast, 'enhancement');
	if (enhance > 0 && cast.weapon === null)
		notices.push({
			text: { key: 'combat.notice.noWeaponToEnchant', values: { name: spell.name } },
		});
	const tokens = [
		...spell.tokens,
		...(hpMax > 0 ? [`flat_bonus:hp_max+${hpMax}`] : []),
		...(enhance > 0 && cast.weapon !== null ? enhancementTokens(enhance, cast.weapon) : []),
	];
	if (!tokens.length && !spell.data.concentration) return play;
	const { ref } = spell.subject;
	const durationRounds = carrierRounds(spell, cast.upcast);
	const carrier = effectInstanceOf(
		{ label: spell.name, tokens, positive: true, ref, durationRounds },
		play.round,
	);
	return {
		...play,
		effects: [...play.effects.filter((effect) => effect.source !== ref), carrier],
	};
}

/** A cast paid from a feature's pool: the pool must name the spell and have a use left — a spent one
 *  says so as a use of the resource would — and it may fix the level the spell is cast at. */
function poolCast(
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
function innateNeedsPool(character: Character, sheet: CharacterSheet, spell: CastSpell): boolean {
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
	const freeCastLevel = intent.item?.level ?? viaPool.freeCastLevel;
	const spell: CastSpell = {
		subject: { ref: intent.spell, level: row.data.level, upcast: row.data.upcast ?? '' },
		data: row.data,
		tokens: tokensOf(row),
		name: localizedName(row, ctx.locale),
	};
	const casterProfile = casterForSpell(sheet, intent.spell);
	const entry = spellEntries(character, sheet).find((known) => known.spell === intent.spell);
	const isPrepared = !!entry && (entry.prepared || entry.alwaysPrepared);
	const ritual =
		intent.ritual === true &&
		canCastAsRitual(casterProfile, {
			ref: intent.spell,
			ritual: spell.data.ritual ?? false,
			isPrepared,
		});
	if (
		!intent.item &&
		casterProfile?.spellbook &&
		row.data.level > 0 &&
		!intent.pool &&
		!ritual &&
		!isPrepared &&
		(entry || intent.ritual)
	)
		return refusal(character, { text: { key: 'combat.notice.bookSpellUnprepared' } });
	if (!intent.item && !ritual && !intent.pool && innateNeedsPool(character, sheet, spell))
		return refusal(character, { text: { key: 'combat.notice.innateCastNeedsPool' } });
	const weapon = weaponFor(character, spell, intent, ctx);
	if (weapon === undefined)
		return { ...quietly(character), asks: [{ kind: PLAY_REQUEST.weapon, spell: intent.spell }] };
	const { paid, slot } = intent.item
		? { paid: quietly(character), slot: null }
		: payForCast(
				character,
				spell,
				{
					ritual,
					...(intent.pool ? { pool: intent.pool } : {}),
					...(intent.pact ? { pact: true } : {}),
					...(intent.slot === undefined ? {} : { slot: intent.slot }),
				},
				ctx,
			);
	if (paid.refused) return paid;

	const caster = paid.character;
	const casting = ctx.derive(caster);
	const slotLevel = Math.max(freeCastLevel ?? 0, castSlotLevel(casting, slot, spell.subject.level));
	const notices: PlayNotice[] = [];
	const concentrating = takeConcentration(caster.play, casting, spell, notices);
	const upcast = upcastAt(casting, spell.subject, slotLevel, intent.pool);
	const play = leaveSpellEffect(concentrating, spell, { upcast, weapon }, notices);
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
					...(intent.item?.dc === undefined ? {} : { dc: intent.item.dc }),
				},
			],
		},
		ctx,
	);
}
