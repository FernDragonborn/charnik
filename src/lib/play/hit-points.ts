/*
 * Hit points and how a character dies, as actions: damage (defenses → temp HP → a form's own →
 * current), healing, temp HP, the concentration save a hit makes due, the death-save track, and the
 * three lethal rules.
 *
 * One unit because they are one rule chain — damage decides instant death, makes the concentration
 * check due and drops you to 0, and the death-save track is what 0 HP leads to.
 *
 * An action that moves hit points, or what their maximum depends on, ends in `settled` (`./settle`),
 * so the rules that FOLLOW such a change hold wherever it came from.
 */
import { storedCount } from './stored-count';
import { LOG_KIND } from '#lib/character/log-kind.ts';
import { naturalOf, rollPool, type Rolled } from '#lib/rules/dice.ts';
import { effectiveHpMax } from '#lib/rules/core.ts';
import {
	applyDamageSensitivity,
	netAdvantage,
	sheetRollEffects,
	type DamageSensitivities,
	type RollEffects,
	type RollName,
	type SensitivityBucket,
} from '#lib/combat/helpers.ts';
import {
	EFFECT_CAUSE,
	type Character,
	type CharacterPlay,
	type DeathCause,
	type EffectInstance,
} from '#lib/character/schema.ts';
import { conditionRow } from '#lib/content/states.ts';
import { rowName } from '#lib/content/loader.ts';
import { titleCase } from '#lib/util/format.ts';
import type { System } from '#lib/rules/pipeline.ts';
import { effectInstanceOf } from './effects';
import type { CharacterSheet } from '#lib/character/derive.ts';
import { endConcentration } from './concentration';
import { leaveForm } from './form';
import { markDead } from './effect-endings';
import { settled } from './settle';
import {
	quietly,
	type PlayContext,
	type PlayLogLine,
	type PlayNotice,
	type PlayOutcome,
} from './outcome';

/** RAW's floor for a concentration save: DC 10, or half the damage taken if that is higher. It is
 *  also the whole DC when the app never saw the hit — a hazard, a shove, a GM call. */
export const CONCENTRATION_DC_FLOOR = 10;
/** The 2024 rules cap that DC; the 2014 rules state none. */
const CONCENTRATION_DC_CAP_2024 = 30;

export const DEATH_SAVE_DC = 10;
/** How many saves of one kind end the dying: the third failure kills, the third success stabilises. */
export const DEATH_SAVE_TRACK = 3;

/**
 * The DC of the concentration save a hit of `damage` makes due: RAW's floor, or half the damage
 * when that is higher, under the cap the 2024 rules state.
 */
export const concentrationSaveDc = (damage: number, system: Character['system']): number =>
	Math.min(
		system === '5.5e' ? CONCENTRATION_DC_CAP_2024 : Number.POSITIVE_INFINITY,
		Math.max(CONCENTRATION_DC_FLOOR, Math.floor(damage / 2)),
	);

/**
 * Stable: at 0 hit points with the third success on the track, and not dead. The track IS the
 * record — RAW resets "the number of both" on becoming stable, and what it leaves here is the three
 * successes that say so and no failures — so there is no second field to disagree with it.
 */
export const isStable = (play: CharacterPlay): boolean =>
	!play.death && play.hp.current === 0 && play.deathSaves.successes >= DEATH_SAVE_TRACK;

/** The third success: stable, with every failure forgotten. */
const STABLE_TRACK = { successes: DEATH_SAVE_TRACK, failures: 0 };

/** One typed part of a hit as it is dealt. */
export interface DamagePart {
	amount: number;
	type: string | null;
}

/** The same part against the character's defenses. */
export interface ResolvedDamagePart {
	raw: number;
	type: string | null;
	final: number;
	bucket: SensitivityBucket;
}

/** One part of a hit against a set of defenses: what was dealt, what it takes. */
export function resolveDamagePart(
	part: DamagePart,
	defenses: DamageSensitivities,
): ResolvedDamagePart {
	const raw = Math.max(0, Math.round(part.amount || 0));
	return { raw, type: part.type, ...applyDamageSensitivity(raw, part.type, defenses) };
}

/**
 * What a part of a hit is CALLED in the log: a catalog key and its values, never a sentence, so the
 * record reads in the language it is read in. The type stands after a separator as a label rather
 * than inside the phrase — a noun set into a frame is what breaks in an inflected language — and a
 * defense that changed the number has a sentence of its own.
 */
function damageTakenName({ raw, type, final, bucket }: ResolvedDamagePart): RollName {
	if (!type)
		return { text: `Damage taken: ${final}`, key: 'combat.log.damageTaken', values: { final } };
	const typeWord = { catalog: 'damageType', id: type };
	return bucket
		? {
				text: `Damage taken: ${final} of ${raw} · ${type} (${bucket})`,
				key: `combat.log.damageTakenDefended.${bucket}`,
				values: { final, raw, type: typeWord },
			}
		: {
				text: `Damage taken: ${final} · ${type}`,
				key: 'combat.log.damageTakenTyped',
				values: { final, type: typeWord },
			};
}

/** The EFFECTIVE hit-point maximum: a manual max still has `hp_max` effects folded onto it (A14). */
export const hitPointMaximum = (character: Character, sheet: CharacterSheet): number =>
	effectiveHpMax(character.play.hp.max ?? null, sheet.maxHp);

/** You are no longer dying: the death-save track resets. */
const notDying = (play: CharacterPlay): CharacterPlay => ({
	...play,
	deathSaves: { successes: 0, failures: 0 },
});

const dead = markDead;

/**
 * RAW, both editions: damage taken while ALREADY at 0 HP is a death-save failure, and a stable
 * creature "stops being stable, and must start making death saving throws again". Unconditional in
 * the book, so it is applied rather than offered. A critical is two failures, and the sheet has no
 * hit to read that from — the player presses the second (`setDeathSavePip`).
 */
function failDeathSaveFromDamage(play: CharacterPlay, notices: PlayNotice[]): CharacterPlay {
	if (play.death) return play;
	const failures = Math.min(DEATH_SAVE_TRACK, play.deathSaves.failures + 1);
	const successes = isStable(play) ? 0 : play.deathSaves.successes;
	notices.push({ text: { key: 'combat.notice.deathFailureFromDamage', values: { count: 1 } } });
	const failed = { ...play, deathSaves: { successes, failures } };
	return failures >= DEATH_SAVE_TRACK ? dead(failed, 'death_saves') : failed;
}

/**
 * Take a hit of one type. It meets its defense BEFORE temp HP soaks anything (RAW ordering); temp
 * HP, a form's own hit points, instant death and the concentration save are asked of what is left.
 * A hit of two types is two of these, and the saves they leave owed are the host's to merge.
 */
export function takeDamage(character: Character, hit: DamagePart, ctx: PlayContext): PlayOutcome {
	let sheet = ctx.derive(character);
	const part = resolveDamagePart(hit, sheet.damageSensitivities);
	const taken = part.final;
	// what the damage WAS is recorded: the hit points only say what was left
	const log: PlayLogLine[] =
		part.raw > 0 ? [{ name: damageTakenName(part), kind: LOG_KIND.damage }] : [];
	const notices: PlayNotice[] = [];

	let play = character.play;
	const soaked = Math.min(play.hp.temp, taken); // temp HP absorbs first
	play = { ...play, hp: { ...play.hp, temp: play.hp.temp - soaked } };
	let left = taken - soaked;

	// A form with hit points of its own takes the hit first. RAW (SRD 5.1): "if you revert as a
	// result of dropping to 0 hit points, any excess damage carries over to your normal form" — and
	// the rest of the hit is then read against the character's own maximum, not the form's.
	const form = play.form;
	if (form?.hpBefore !== undefined && left >= play.hp.current) {
		const excess = left - play.hp.current;
		play = leaveForm(play);
		notices.push({
			text: { key: 'combat.notice.formBroken' },
			description: { key: 'combat.notice.formBrokenBody', values: { excess } },
			rows: { name: form.monster },
			kind: LOG_KIND.effect,
		});
		left = excess;
		sheet = ctx.derive({ ...character, play });
	}

	const before = play.hp.current;
	play = { ...play, hp: { ...play.hp, current: Math.max(0, before - left) } };
	const pastZero = play.hp.current === 0 && left > 0 ? left - before : undefined;
	// INSTANT DEATH (SRD 5.1 "Instant Death"): damage reduces you to 0 AND the damage REMAINING
	// equals or exceeds your hit-point MAXIMUM (the full max, not half) → you die outright, no death
	// saves. The same threshold covers "Damage at 0 Hit Points" (already at 0 → the leftover is the
	// whole hit). SRD 5.2.1 omits the chapter that carries this rule and only cross-references it, so
	// both editions run the 5.1 text. docs/internals/rules-core.md ▸ RAW, RAI, and saying which
	if (play.hp.current === 0 && left - before >= hitPointMaximum(character, sheet))
		play = dead(play, 'massive_damage');
	if (before > 0 && play.hp.current === 0) play = fallUnconscious(play, character.system, ctx);
	// `taken`, not `left`: the text says "any damage", and temp HP soaking it does not un-hit a
	// dying body
	if (before === 0 && taken > 0) play = failDeathSaveFromDamage(play, notices);
	// Damage while concentrating makes a CON save due. It is OWED, not rolled: the player presses
	// it. At 0 HP concentration ends on its own.
	const owed =
		taken > 0 && play.concentration && play.hp.current > 0
			? {
					dc: concentrationSaveDc(taken, character.system),
					damage: taken,
					spell: play.concentration,
				}
			: undefined;
	return settled(
		{
			character: { ...character, play },
			log,
			notices,
			...(owed ? { concentrationSave: owed } : {}),
			...(pastZero !== undefined ? { pastZero } : {}),
		},
		ctx,
	);
}

/** The condition the drop to 0 puts on, by the id both packs give it. */
const UNCONSCIOUS_CONDITION_ID = 'unconscious';

/**
 * RAW, both editions: at 0 hit points the character falls unconscious, until they regain one (SRD
 * 5.1 "Falling Unconscious"; SRD 5.2.1 "a Stable creature … still has the Unconscious condition").
 * Put on at the DROP and stored as an ordinary condition tagged with its cause, so it counts where
 * any condition counts and the player may still take it off: nothing puts it back until the next
 * drop. Regaining a hit point takes off this one alone (`settle.ts`). A death in the same blow
 * leaves it off — the verdict says more.
 */
function fallUnconscious(play: CharacterPlay, system: System, ctx: PlayContext): CharacterPlay {
	if (play.death) return play;
	const row = conditionRow(ctx.graph, system, UNCONSCIOUS_CONDITION_ID);
	const fallen: EffectInstance = {
		...effectInstanceOf(
			{
				label: row ? rowName(row) : titleCase(UNCONSCIOUS_CONDITION_ID),
				tokens: [`apply_condition:${UNCONSCIOUS_CONDITION_ID}`],
				positive: false,
				durationRounds: 0,
			},
			play.round,
		),
		cause: EFFECT_CAUSE.zeroHp,
	};
	return { ...play, effects: [...play.effects, fallen] };
}

/**
 * "That was one blow": the hit that dropped the character to 0 and the hit after it were two damage
 * types of ONE attack — one press is one type (`characters.md`), so a blow of two types is two
 * presses. One blow at 0 hit points is one hit, not a second one: the failure the second press
 * recorded is taken back, and massive damage is read against what the WHOLE blow carried past 0
 * (`pastZero`, both presses summed). SRD 5.1, Instant Death; Damage at 0 Hit Points.
 */
export function oneBlow(
	character: Character,
	{ pastZero }: { pastZero: number },
	ctx: PlayContext,
): PlayOutcome {
	let play = character.play;
	if (play.hp.current !== 0 || play.deathSaves.failures === 0)
		return { ...quietly(character), refused: true };
	const killedByTrack = play.death?.cause === 'death_saves';
	play = {
		...play,
		...(killedByTrack ? { death: null } : {}),
		deathSaves: { ...play.deathSaves, failures: play.deathSaves.failures - 1 },
	};
	if (pastZero >= hitPointMaximum(character, ctx.derive(character)))
		play = dead(play, 'massive_damage');
	return settled({ character: { ...character, play }, log: [], notices: [] }, ctx);
}

/** A dead character neither heals nor rests: those would fill the hit points while `death` stays set,
 *  and the way back from a mistaken death is `takeBackLastSave` or a revival, which a full bar refuses.
 *  The refusal, or `null` for a character who is alive. */
export function refusedWhileDead(character: Character): PlayOutcome | null {
	if (!character.play.death) return null;
	return {
		...quietly(character),
		refused: true,
		notices: [
			{
				text: { key: 'combat.notice.deadCannotHeal' },
				description: { key: 'combat.notice.deadCannotHealBody' },
			},
		],
	};
}

/** Heal. The log records what came BACK rather than what was asked: healing past the maximum is
 *  lost, and the line says so by being smaller. */
export function heal(
	character: Character,
	intent: { amount: number },
	ctx: PlayContext,
): PlayOutcome {
	const dead = refusedWhileDead(character);
	if (dead) return dead;
	const hp = character.play.hp;
	const amount = Math.max(0, Math.round(intent.amount));
	const current = Math.min(hitPointMaximum(character, ctx.derive(character)), hp.current + amount);
	const restored = current - hp.current;
	return settled(
		{
			character: { ...character, play: { ...character.play, hp: { ...hp, current } } },
			log:
				restored > 0
					? [
							{
								name: {
									text: `Hit points restored: ${restored}`,
									key: 'combat.log.hitPointsRestored',
									values: { restored },
								},
								kind: LOG_KIND.healing,
							},
						]
					: [],
			notices: [],
		},
		ctx,
	);
}

/** Set Temporary Hit Points to an amount — set, never added: they do not stack. */
export function setTempHp(character: Character, intent: { amount: number }): PlayOutcome {
	// the save schema holds an integer: a 2.5 or an Infinity would make every later save refuse
	if (!Number.isFinite(intent.amount)) return { ...quietly(character), refused: true };
	const hp = { ...character.play.hp, temp: storedCount(intent.amount) };
	return quietly({ ...character, play: { ...character.play, hp } });
}

/** A d20 with what the sheet's effects say of this roll, and `mod` added. */
const rollD20 = (fx: RollEffects, mod: number, ctx: PlayContext): Rolled =>
	rollPool(
		{ 20: 1 },
		{ ...fx, mod, advantage: netAdvantage(fx), ...(ctx.rng ? { rng: ctx.rng } : {}) },
	);

/**
 * Roll a death save: a d20 against 10, with whatever `save.death` picks up (Bless, exhaustion).
 * RAW: a natural 20 puts you back up at 1 HP; a natural 1 is two failures; 10 or more is a success,
 * and the third leaves you stable; the third failure kills. Nobody who is not dying rolls one — a
 * stable creature "doesn't make death saving throws" — so there the press is refused.
 */
export function rollDeathSave(character: Character, ctx: PlayContext): PlayOutcome {
	const dying = character.play.hp.current === 0 && !character.play.death;
	if (!dying || isStable(character.play)) return { ...quietly(character), refused: true };
	const fx = sheetRollEffects(character, ctx.derive(character), 'save.death');
	const r = rollD20(fx, fx.flat, ctx);
	let play = character.play;
	const { successes, failures } = play.deathSaves;
	const natural = naturalOf(r);
	if (natural === 20) {
		play = notDying({ ...play, hp: { ...play.hp, current: 1 } });
	} else if (natural === 1) {
		play = {
			...play,
			deathSaves: { successes, failures: Math.min(DEATH_SAVE_TRACK, failures + 2) },
		};
	} else if (r.total >= DEATH_SAVE_DC) {
		play = {
			...play,
			deathSaves: { successes: Math.min(DEATH_SAVE_TRACK, successes + 1), failures },
		};
		if (play.deathSaves.successes >= DEATH_SAVE_TRACK) play = { ...play, deathSaves: STABLE_TRACK };
	} else {
		play = {
			...play,
			deathSaves: { successes, failures: Math.min(DEATH_SAVE_TRACK, failures + 1) },
		};
	}
	// "On your third failure, you die" — checked once, after every branch, so a natural 1's DOUBLE
	// failure is as lethal as a third single one.
	if (play.deathSaves.failures >= DEATH_SAVE_TRACK) play = dead(play, 'death_saves');
	return settled(
		{
			character: { ...character, play },
			// quiet: the block the player pressed is what shows the save, and a card would cover it
			log: [{ name: { text: 'Death save', key: 'combat.roll.deathSave' }, rolled: r, quiet: true }],
			// nothing is SAID of the outcome: the block lights the saves, stands the character up or
			// names the ending, and a notice raised over it would cover the place that says so
			notices: [],
		},
		ctx,
	);
}

/** One pip of a death-save track, pressed by hand. */
export interface DeathSavePip {
	kind: 'successes' | 'failures';
	index: number;
}

/**
 * Set a death-save track by hand (players track at the table too): pressing a pip fills to it, or
 * clears it when it is already the last filled one. A track filled by hand means what the rolled
 * one means — the third failure kills, the third success leaves you stable — and a failure pressed
 * on a stable character is the damage that ends being stable.
 */
export function setDeathSavePip(character: Character, { kind, index }: DeathSavePip): PlayOutcome {
	const saves = character.play.deathSaves;
	const count = saves[kind] === index + 1 ? index : index + 1;
	const pressed = { ...saves, [kind]: count };
	const unsettled = kind === 'failures' && count > 0 && isStable(character.play);
	let play: CharacterPlay = {
		...character.play,
		deathSaves: unsettled ? { ...pressed, successes: 0 } : pressed,
	};
	if (kind === 'failures' && count >= DEATH_SAVE_TRACK) play = dead(play, 'death_saves');
	if (kind === 'successes' && count >= DEATH_SAVE_TRACK)
		play = { ...play, deathSaves: STABLE_TRACK };
	return quietly({ ...character, play });
}

/**
 * Take the save that ENDED it back: the third success, or the third failure that killed. A track is
 * also pressed by hand, and the press that ends the dying is the one a slip costs most — without
 * this the way back from a mis-pressed skull is a revival, which takes a level of exhaustion and
 * hands out a hit point. A death the track did not cause is not this action's to undo.
 */
export function takeBackLastSave(character: Character): PlayOutcome {
	const play = character.play;
	const kept = DEATH_SAVE_TRACK - 1;
	if (play.death?.cause === 'death_saves' && play.hp.current === 0)
		return quietly({
			...character,
			play: { ...play, death: null, deathSaves: { ...play.deathSaves, failures: kept } },
		});
	if (isStable(play))
		return quietly({
			...character,
			play: { ...play, deathSaves: { successes: kept, failures: 0 } },
		});
	return { ...quietly(character), refused: true };
}

/**
 * Record a death. The three lethal rules (massive damage · three death-save failures · the top of
 * the exhaustion ladder) all land here, so "what happens when you die" is one place. Death is
 * AUTOMATIC in RAW (no "you can"), so it is applied; the player still owns the way back.
 */
export function die(character: Character, cause: DeathCause): PlayOutcome {
	const play = dead(character.play, cause);
	return quietly(play === character.play ? character : { ...character, play });
}

/**
 * "I was revived" — the way back from death. RAW leaves the hit points to the revival effect, so
 * this applies the Revivify FLOOR (at least 1 HP, never taking hit points away — a character who
 * died of Exhaustion at full HP keeps them) and clears the death-save track. Exhaustion drops to
 * one below the level they died with, per the 2024 glossary ("If the creature died with any Exhaustion levels, it returns with 1
 * fewer level") — in BOTH editions, because reviving straight back onto a lethal exhaustion 6 would
 * kill you again on the spot; RAW is silent in 2014, so RAI wins (docs/internals/rules-core.md ▸
 * RAW, RAI, and saying which). Everything else (conditions, curses) survives death per RAW. Like
 * the death, it is the block's to say: the character is seen to get back up.
 */
export function revive(character: Character): PlayOutcome {
	const play = character.play;
	// one fewer than the level they DIED with, and never a level put back: lowered by hand while
	// dead, the level already is that, and taking one more off would take two for one death
	const diedWith = play.death?.exhaustion ?? play.exhaustion;
	return quietly({
		...character,
		play: notDying({
			...play,
			death: null,
			exhaustion: Math.max(0, Math.min(play.exhaustion, diedWith - 1)),
			hp: { ...play.hp, current: Math.max(1, play.hp.current) },
		}),
	});
}

/**
 * Roll a concentration save: CON save against `dc`, or against the RAW floor when the table asks for
 * one the app saw no hit for. The CON-save value already folds `save.con` flat effects, so the roll
 * does not add them again; advantage and bonus dice (War Caster, Bless) still ride.
 *
 * A MISS ENDS THE SPELL. RAW leaves nothing to decide — a failed save ends concentration — so what
 * the player was offered is the ROLL.
 */
export function rollConcentrationSave(
	character: Character,
	intent: { dc?: number },
	ctx: PlayContext,
): PlayOutcome {
	if (!character.play.concentration) return quietly(character);
	const sheet = ctx.derive(character);
	const dc = intent.dc ?? CONCENTRATION_DC_FLOOR;
	const fx = sheetRollEffects(character, sheet, 'save.con');
	const r = rollD20(fx, sheet.abilities.con.save.value, ctx);
	const held = r.total >= dc;
	const values = { total: r.total, dc };
	return settled(
		{
			character: held ? character : { ...character, play: endConcentration(character.play) },
			// quiet, and a held save raises no notice: the line that asked says what came up
			log: [
				{
					name: { text: 'Concentration save', key: 'combat.roll.concentration' },
					rolled: r,
					quiet: true,
				},
			],
			notices: held
				? []
				: [
						{
							text: { key: 'combat.notice.concentrationFailed', values },
							description: { key: 'combat.notice.concentrationFailedBody' },
							kind: LOG_KIND.concentration,
						},
					],
		},
		ctx,
	);
}
