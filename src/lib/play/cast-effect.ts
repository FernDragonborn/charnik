/*
 * What a cast leaves behind (`cast.ts`): the concentration it takes, the effect its own tokens and its
 * upcast put on the caster, and the weapon a magic-weapon buff lands on.
 */
import type { LoadedRowOf } from '#lib/content/loader.ts';
import { withCastSlot, withSpellcastingMod } from '#lib/effects/context.ts';
import { evalUpcast } from '#lib/effects/upcast.ts';
import type { Character, CharacterPlay } from '#lib/character/schema.ts';
import type { CharacterSheet } from '#lib/character/derive.ts';
import { UNARMED_STRIKE_ID, type Attack } from '#lib/combat/helpers.ts';
import { durationToRounds } from '#lib/combat/effect-duration.ts';
import { sheetAttacks } from '#lib/combat/form-attacks.ts';
import { casterForSpell, enhancementTokens } from '#lib/combat/spells.ts';
import { endConcentration } from './concentration';
import { effectInstanceOf } from './effects';
import type { PlayContext, PlayNotice } from './outcome';
import { LOG_KIND } from '#lib/character/log-kind.ts';
import type { CastIntent } from './cast';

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

/** A spell as a cast reads it: its row, what its upcast is read against, and its name. */
export interface CastSpell {
	subject: UpcastSubject;
	data: LoadedRowOf<'spell'>['data'];
	tokens: string[];
	name: string;
}

/**
 * The weapon a magic-weapon buff lands on, settled BEFORE anything is spent: with one weapon there
 * is nothing to ask, with several the answer is `undefined` — ask — and with none it is `null`, and
 * the cast goes ahead and says so. Any other spell lands on none.
 */
export function weaponFor(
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

export const isMoved = (notice: PlayNotice): boolean => notice.kind === LOG_KIND.concentration;

/**
 * A concentration spell becomes the concentration, and the prior spell's effect goes down with it
 * (5e: one at a time) — unless a state forbids concentration (RAW: a Barbarian cannot maintain it
 * while raging), in which case the spell is cast and SAYS it holds none.
 */
export function takeConcentration(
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
export function leaveSpellEffect(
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
