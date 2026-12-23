/*
 * The rolls a cast makes — a spell attack's to-hit and its damage, a save spell's damage, a heal,
 * temporary hit points, and the bare log marker of a cast that rolls nothing. One unit because every
 * one of them is the same assembly: the spell's typed parts, the upcast folded in by type, the
 * character's roll effects on the primary part, then the tray or the log.
 *
 * What a slot ADDS is not decided here. `SpellCasting` owns the upcast evaluation, because the
 * carrier effect and the weapon picker read it too, and hands it in as `UpcastReads`.
 */
import { LOG_KIND } from '#lib/character/log-kind.ts';
import { toast } from '#lib/toast/toast.ts';
import { t } from '#lib/i18n/index.ts';
import type { SaidText } from '#lib/util/say.ts';
import { rollPool } from '#lib/rules/dice.ts';
import { NOTE_KEY, nameFields, type RollName } from '#lib/combat/roll.ts';
import { ROLL_SWING, type RollSwing } from '#lib/combat/row-menu.ts';
import { SPELL_OUTCOME, saidNote, spellRollName, type SpellOutcomeKind } from './spell-roll-name';
import type { CharacterSheet } from '#lib/character/derive.ts';
import type { SpellcastingClass } from '#lib/character/spell-attribution.ts';
import {
	wantsTray,
	netAdvantage,
	NO_ROLL_EFFECTS,
	type RollEffects,
	casterForSpell,
	formatDamageParts,
	rollDamageParts,
	dealsDamage,
	dieModsOf,
	type DamagePart,
	type DamagePartSpec,
	type SpellRow,
	type MenuKind,
} from '#lib/combat/helpers.ts';
import type { RollSpec, RollJournal } from './roll-journal.svelte';
import { combinePools } from '#lib/effects/upcast.ts';
import { HEAL_MODIFIER } from '#lib/content/schemas.ts';
import { withCastSlot } from '#lib/effects/context.ts';
import type { ExprContext } from '#lib/effects/expression-evaluator.ts';

/** The upcast contribution to ONE cast: the folded damage/heal deltas as typed parts (item 2 —
 *  `damage:cold:…` routes to the cold part), the slot it came out of, and the provenance the roll
 *  records about it (item 4). */
type UpcastCast = {
	deltas: DamagePart[];
	/** The slot it was cast from, when that is ABOVE the spell's own level. Absent at the base slot,
	 *  which is what decides whether the roll's name carries a "(slot N)" at all. */
	upcastSlot?: number;
	/** The roll's provenance as FACTS — said at the card, never written into `log.jsonl` as English
	 *  (`internals/roller.md` ▸ Conventions). */
	noteParts: SaidText[];
};

/** What a cast's rolls need from the sheet around them. */
export interface CastRollsHost {
	sheet: CharacterSheet | null;
	journal: RollJournal;
	effectsFor(key: string, scopes?: Set<string>, cast?: ExprContext): RollEffects;
	consumeAttack(): boolean;
	attackAfterFirst(scopes: Set<string>): RollEffects | undefined;
	openRoll(spec: RollSpec, e: Event): void;
	openMenu(kind: MenuKind, e: Event): void;
}

/** A magnitude an upcast scales as one flat number, by the slot it is cast from. */
export type UpcastFlatKind = 'hp_max' | 'temp_hp' | 'enhancement';

/** What casting from a given slot adds, as the rolls read it. */
export interface UpcastReads {
	upcastDamageParts(r: SpellRow, slotLevel: number): DamagePart[];
	upcastFlatDelta(r: SpellRow, slotLevel: number, kind: UpcastFlatKind): number;
	castPreview(r: SpellRow, slotLevel: number): string;
	previewBeyondDice(r: SpellRow, slotLevel: number): string;
	volleyOf(r: SpellRow, slotLevel: number): number;
}

/** What a cast is IN SCOPE of, so a bonus can name one spell (`flat_bonus:damage.eldritch_blast+3`,
 *  Agonizing Blast) instead of every roll the character makes: the spell's own id, `spell` for any
 *  spell, and the class it is cast AS (Innate Sorcery's "Sorcerer spells you cast") — the same
 *  vocabulary a weapon's id and its tags use, because a scope is a name, not an enum. */
/** The scope every spell's roll carries beside its own id (`advantage:attack.spell`). */
const SPELL_SCOPE = 'spell';
const spellScopes = (r: SpellRow, caster: SpellcastingClass | undefined): Set<string> =>
	new Set([r.id, SPELL_SCOPE, ...(caster ? [caster.classId, caster.ability] : [])]);

/** A typed upcast delta joins the part sharing its type. An untyped delta joins the first part. */
export function mergeSpellDamage(base: DamagePart[], deltas: DamagePart[]): DamagePart[] {
	const parts: DamagePart[] = base.map((p) => ({
		pool: { ...p.pool },
		mod: p.mod,
		type: p.type,
	}));
	for (const d of deltas) {
		const idx = d.type ? parts.findIndex((p) => p.type === d.type) : 0;
		const hit = idx >= 0 ? parts[idx] : undefined;
		if (hit) {
			const merged = combinePools(hit.pool, hit.mod, d.pool, d.mod);
			parts[idx] = { pool: merged.pool, mod: merged.flat, type: hit.type };
		} else parts.push({ pool: { ...d.pool }, mod: d.mod, type: d.type });
	}
	return parts;
}

export class SpellCastRolls {
	constructor(
		private host: CastRollsHost,
		private upcast: UpcastReads,
	) {}

	/** The cast's flat modifiers ride on the primary part so multiple damage types add them once. */
	private spellDamageParts(
		r: SpellRow,
		primaryFx: RollEffects,
		deltas: DamagePart[],
	): DamagePartSpec[] {
		return mergeSpellDamage(r.damageParts, deltas).map((p, i) => ({
			dice: p.pool,
			mod: p.mod + (i === 0 ? primaryFx.flat : 0),
			type: p.type,
			...(i === 0 ? { bonusDice: primaryFx.bonusDice, mods: primaryFx } : {}),
		}));
	}

	private rollSpellAttack(
		r: SpellRow,
		e: Event,
		caster: SpellcastingClass,
		cast: { up: UpcastCast; times: number; swing: RollSwing },
	): void {
		const { up, times, swing } = cast;
		const scopes = spellScopes(r, caster);
		const fx = this.host.effectsFor('attack', scopes);
		const later = this.host.attackAfterFirst(scopes);
		const advantage = (effects: RollEffects) =>
			netAdvantage({
				advantage: effects.advantage || swing === ROLL_SWING.advantage,
				disadvantage: effects.disadvantage || swing === ROLL_SWING.disadvantage,
			});
		const dmgFx = this.host.effectsFor('damage', scopes);
		const toHit = caster.attack.value + fx.flat;
		const parts = this.spellDamageParts(r, dmgFx, up.deltas);
		const hasDmg = dealsDamage(parts);
		// The spell's own name and nothing appended: the card already says TO HIT above the number, so
		// "(spell attack)" restated in the label what the row's own captions say — and it said it twice
		// over on an action that throws more than once. A weapon attack has always logged just its name.
		const label = { text: r.name };
		if (wantsTray(e)) {
			this.host.openRoll(
				{
					// the NAME as fields, never a finished sentence: the tray carries the key and its values
					// into the recorded row, so a roll sent through the tray reads in the language the log is
					// READ in — the same record the instant path below writes
					...nameFields(label),
					test: {
						dice: { 20: 1 },
						mod: toHit,
						advantage: advantage(fx),
						...(later ? { laterAdvantage: advantage(later) } : {}),
						bonusDice: fx.bonusDice,
						mods: dieModsOf(fx),
					},
					...(hasDmg ? { damage: parts } : {}),
					// the tray's note is an editable PILL — the moment provenance lands there it is the
					// player's own text, so it is said once here rather than carried as facts
					...(saidNote(up.noteParts) ? { note: saidNote(up.noteParts) } : {}),
					...(times > 1 ? { times } : {}),
					attack: true,
				},
				e,
			);
		} else {
			// N beams = N separate attacks, each with its own to-hit and its own damage — one action, so
			// one toast, N log lines. This used to roll ONE and ask the player to roll the rest by hand.
			this.host.journal.pushVolley(
				label,
				times,
				(index) => ({
					r: rollPool(
						{ 20: 1 },
						{ ...fx, mod: toHit, advantage: advantage(index > 0 && later ? later : fx) },
					),
					...(hasDmg ? { damage: rollDamageParts(parts) } : {}),
				}),
				up.noteParts,
			);
			this.host.consumeAttack();
		}
	}

	/** The typed roll parts + kind label for a non-attack cast: a `save` deals damage, `auto` heals,
	 *  `temp` grants temporary HP. A DICE heal (Cure Wounds "1d8 + mod") adds the spellcasting mod; a
	 *  FLAT heal (Heal's 70) and temp HP (False Life) do NOT — in SRD the ability mod rides dice-valued
	 *  HEALING only (item 6). Damage effects never ride a heal / temp-HP roll, so its "primary fx" is
	 *  just that mod (0 for temp) as a flat. temp HP scales via its OWN `temp_hp` upcast delta, damage /
	 *  heal via the typed damage/heal delta pool (item 3). */
	/** What a healing cast adds besides its dice: the spellcasting modifier on a dice heal, and
	 *  whatever heals more by the slot it is cast from (Disciple of Life), read at that slot. */
	private healEffects(
		r: SpellRow,
		caster: SpellcastingClass | undefined,
		slotLevel: number,
		healMod: number,
	): RollEffects {
		const base = this.host.sheet?.castCtx;
		const cast = base ? withCastSlot(base, slotLevel, r.level) : undefined;
		const fx = this.host.effectsFor('heal', spellScopes(r, caster), cast);
		return { ...NO_ROLL_EFFECTS, flat: healMod + fx.flat, bonusDice: fx.bonusDice };
	}

	private spellOutcomeParts(
		r: SpellRow,
		caster: SpellcastingClass | undefined,
		up: UpcastCast,
		slotLevel: number,
	): { parts: DamagePartSpec[]; kind: SpellOutcomeKind } {
		const heal = r.resolution === 'auto';
		const temp = r.resolution === 'temp';
		const healMod =
			heal && r.healModifier === HEAL_MODIFIER.spellcasting && caster
				? (this.host.sheet?.abilities[caster.ability]?.mod ?? 0)
				: 0;
		const primaryFx: RollEffects = temp
			? NO_ROLL_EFFECTS
			: heal
				? this.healEffects(r, caster, slotLevel, healMod)
				: this.host.effectsFor('damage', spellScopes(r, caster));
		const tempDelta = temp ? this.upcast.upcastFlatDelta(r, slotLevel, 'temp_hp') : 0;
		const deltas = temp ? (tempDelta ? [{ pool: {}, mod: tempDelta, type: '' }] : []) : up.deltas;
		return {
			parts: this.spellDamageParts(r, primaryFx, deltas),
			kind: temp ? SPELL_OUTCOME.tempHp : heal ? SPELL_OUTCOME.healing : SPELL_OUTCOME.damage,
		};
	}

	/** The roll half of a cast: an attack spell rolls its TO-HIT (attack-keyed effects) then queued
	 *  damage; a damage/heal spell rolls its dice (auto = healing + spellcasting mod); a no-roll cast
	 *  logs a marker. Uses the class the spell is cast AS (A18), not classes[0]. */
	rollSpellCast(
		r: SpellRow,
		e: Event,
		{
			ritual,
			slotLevel,
			pool,
			swing = ROLL_SWING.straight,
			dc,
		}: {
			ritual: boolean;
			slotLevel: number;
			pool?: string;
			swing?: RollSwing | undefined;
			/** An item's own save DC, said under the roll in place of the caster's. */
			dc?: number;
		},
	): void {
		const caster =
			casterForSpell(this.host.sheet, r.ref, pool) ?? this.host.sheet?.spellcasting.classes[0];
		const deltas = this.upcast.upcastDamageParts(r, slotLevel);
		// the upcast note below says the slot's dice; the preview then says only what a slot scales
		// beyond them (targets, area, duration), so the log names each addition once
		const saysDice = deltas.length > 0 && r.damageParts.length > 0;
		const preview =
			slotLevel <= r.level
				? ''
				: saysDice
					? this.upcast.previewBeyondDice(r, slotLevel)
					: this.upcast.castPreview(r, slotLevel);
		// item 4: a fuller provenance line for the roll log — the boosted dice split into base + upcast,
		// so a bigger total is explained ("8d6 fire base + 2d6 fire @ slot 5"), not just tagged with the slot.
		// a damage string the parse could not fully read is a CONTENT defect, and it rides the same
		// provenance line rather than waiting to be noticed as a total that came out short
		const unread = r.damageParts.flatMap((p) => p.issues ?? []);
		const noteParts: SaidText[] = [
			...(saysDice
				? [
						{
							key: NOTE_KEY.upcast,
							values: {
								base: formatDamageParts(r.damageParts),
								added: formatDamageParts(deltas),
								slot: slotLevel,
							},
						},
					]
				: []),
			...(preview ? [{ key: NOTE_KEY.upcastPreview, values: { slot: slotLevel, preview } }] : []),
			...(unread.length
				? [{ key: NOTE_KEY.damageUnread, values: { fragments: { list: unread } } }]
				: []),
			...(dc === undefined ? [] : [{ key: NOTE_KEY.itemDc, values: { dc } }]),
		];
		const up: UpcastCast = {
			deltas,
			...(slotLevel > r.level ? { upcastSlot: slotLevel } : {}),
			noteParts,
		};
		if (r.resolution === 'hit' && caster) {
			this.rollSpellAttack(r, e, caster, { up, times: this.upcast.volleyOf(r, slotLevel), swing });
			return;
		}
		const { parts, kind } = this.spellOutcomeParts(r, caster, up, slotLevel);
		if (parts.some((p) => Object.keys(p.dice).length > 0 || p.mod !== 0)) {
			this.rollDamageEntry(spellRollName(r.name, kind, up.upcastSlot), parts, e, up.noteParts);
		} else {
			// a cast with no roll (buff/utility): a bare log marker, not a rolled total. The spell's own
			// name is DATA and rides as a value; whether it was a ritual picks the whole phrase, because
			// a parenthetical tacked onto a translated sentence is not one a translator can move.
			const suffix = ritual ? ' (ritual)' : '';
			this.host.journal.logMarker(
				{
					text: `Cast ${r.name}${suffix}`,
					key: ritual ? 'combat.log.castRitual' : 'combat.log.cast',
					values: { name: r.name },
				},
				undefined,
				LOG_KIND.cast,
			);
			toast(t('combat.notice.castSpell', { name: r.name, suffix }));
		}
	}

	/** Roll a spell's damage/heal from its typed parts: the FIRST part is the primary (rolled + shown as
	 *  the entry); the rest are typed damage lines under it (Ice Knife's cold under its piercing). A tray
	 *  intent (`wantsTray(e)` — Shift-click) opens the prefilled tray instead of rolling instantly
	 *  (queuing the rest as its follow-up). */
	private rollDamageEntry(
		name: RollName,
		parts: DamagePartSpec[],
		e: Event,
		noteParts: SaidText[],
	): void {
		const [primary, ...rest] = parts;
		if (!primary) return;
		if (wantsTray(e)) {
			// EVERY part is damage — there is no d20 here. The tray used to put the primary part on the
			// pool it built the to-hit from, which under the roller's line model would give a Fireball an
			// advantage toggle and a to-hit total.
			const note = saidNote(noteParts);
			// a spell's NAME is data and the phrase around it is a key — both travel, on this path too
			this.host.journal.prefill({
				...nameFields(name),
				damage: parts,
				...(note ? { note } : {}),
			});
			this.host.openMenu('dice', e);
		} else {
			this.host.journal.pushRoll(
				// a spell's NAME is DATA — a content row's own word; the phrase around it is a key
				name,
				rollPool(primary.dice, {
					...(primary.mods ?? {}),
					mod: primary.mod,
					...(primary.bonusDice ? { bonusDice: primary.bonusDice } : {}),
				}),
				rest.length ? rollDamageParts(rest) : undefined,
				noteParts,
			);
		}
	}
}
