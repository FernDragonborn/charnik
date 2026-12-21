/*
 * The rules that FOLLOW a change in play-state, whoever made it.
 *
 * Each is a consequence RAW leaves no choice about, and each has several causes that know nothing of
 * it: hit points come back from a heal, a rest and a form; concentration breaks on a hit, a
 * condition and a rage; a form ends with its effect, a state or a death. So they are stated once, here, and every action ends in `settled` — a rule
 * enforced by something that watches a screen holds only while that screen is mounted.
 */
import { LOG_KIND } from '#lib/character/log-kind.ts';
import { effectiveHpMax } from '#lib/rules/core.ts';
import { EFFECT_CAUSE, type Character } from '#lib/character/schema.ts';
import type { CharacterSheet } from '#lib/character/derive.ts';
import { endConcentration } from './concentration';
import { leaveForm } from './form';
import { quietly, type PlayContext, type PlayNotice, type PlayOutcome } from './outcome';
import { isIncapacitated } from './conditions';
import { effectRow, withoutEffects } from './effect-endings';
import { evalExpression } from '#lib/effects/expression-evaluator.ts';
import type { ContentGraph } from '#lib/content/loader.ts';

/** One rule's consequence can be another's cause — concentration ending takes an `hp_max` effect
 *  down, which lowers the maximum. More passes than rules is a loop in the rules themselves. */
const SETTLE_PASSES = 8;

/**
 * Current hit points never stand above the effective maximum — an `hp_max` effect that ended (Aid)
 * or a manual max that was lowered pulls them down.
 *
 * And above 0 hit points nothing about dying is true, so the death-save track does not survive
 * there. RAW, both editions: "The number of both is reset to zero when you regain any hit points or
 * become stable". A DEAD character is left alone: one can die at full hit points (exhaustion), and
 * their track is a record.
 */
function settleHitPoints(character: Character, sheet: CharacterSheet): Character {
	let play = character.play;
	const max = effectiveHpMax(play.hp.max ?? null, sheet.maxHp);
	if (play.hp.current > max) play = { ...play, hp: { ...play.hp, current: max } };
	const tracked = play.deathSaves.successes > 0 || play.deathSaves.failures > 0;
	if (!play.death && play.hp.current > 0 && tracked)
		play = { ...play, deathSaves: { successes: 0, failures: 0 } };
	// the Unconscious the drop put on ends with a hit point back; one from anywhere else stays
	if (play.hp.current > 0 && play.effects.some((effect) => effect.cause === EFFECT_CAUSE.zeroHp))
		play = {
			...play,
			effects: play.effects.filter((effect) => effect.cause !== EFFECT_CAUSE.zeroHp),
		};
	return play === character.play ? character : { ...character, play };
}

/** RAW: dropping to 0 hit points, becoming Incapacitated, or gaining a state that forbids it (Rage
 *  — a `blocks_concentration` marker, so any homebrew state carrying one behaves the same) ENDS
 *  concentration. */
function endBrokenConcentration(character: Character, sheet: CharacterSheet): Character {
	const play = character.play;
	if (!play.concentration) return character;
	const broken =
		play.hp.current <= 0 || isIncapacitated(character, sheet) || sheet.facts.breaksConcentration;
	return broken ? { ...character, play: endConcentration(play) } : character;
}

/**
 * A form that has ended is left. Its carrier effect gone is the form gone — the Effects panel's ✕,
 * its clock running out and a rest all remove an effect and know nothing of forms — and that needs
 * no saying. Its own rules ending it does: "You automatically revert if you fall unconscious, drop
 * to 0 hit points, or die" (SRD 5.1), "until you … have the Incapacitated condition, or die" (SRD
 * 5.2.1). The states are the feature's `ends_when` statements, and death answers for all of them.
 * 0 hit points is NOT one of them: it ends a form that has hit points of its own, because those are
 * what ran out, and SRD 5.2.1 — whose druid keeps their own — does not name it.
 */
function endFinishedForm(character: Character, sheet: CharacterSheet): PlayOutcome {
	const play = character.play;
	const form = play.form;
	if (!form) return quietly(character);
	const left = { ...character, play: leaveForm(play) };
	if (!play.effects.some((effect) => effect.source === form.monster)) return quietly(left);
	const endsWhen = sheet.facts.forms.find((rules) => rules.id === form.id)?.endsWhen ?? [];
	const stated =
		endsWhen.length > 0 &&
		(!!play.death || endsWhen.some((state) => sheet.facts.conditions.includes(state)));
	const spent = form.hpBefore !== undefined && play.hp.current <= 0;
	if (!stated && !spent) return quietly(character);
	return {
		...quietly(left),
		notices: [
			{
				text: { key: 'combat.notice.formEnded' },
				rows: { name: form.monster },
				kind: LOG_KIND.effect,
			},
		],
	};
}

/**
 * An effect whose own row says when it stops (`ends_if`) ends the moment that holds — a Rage when
 * its barbarian drops (SRD 5.1 "knocked unconscious"; SRD 5.2.1 Incapacitated or Heavy armor), and
 * whatever ends with it goes too. With effects-auto off there is no sheet state to ask, so nothing
 * ends on its own.
 */
function endStatedEffects(
	character: Character,
	sheet: CharacterSheet,
	graph: ContentGraph,
): Character {
	const ctx = sheet.castCtx;
	if (!ctx) return character;
	return withoutEffects(
		character,
		(effect) => {
			const rule = effectRow(effect, graph)?.data.ends_if;
			if (!rule) return false;
			const result = evalExpression(rule, ctx);
			// shortcut: an unreadable `ends_if` ends nothing and is not reported in play; the shipped rows
			// are held by a content test — report it as a content issue once a homebrew row needs it
			return result.ok && result.value.type === 'number' && result.value.value !== 0;
		},
		graph,
	);
}

/**
 * Apply every rule until nothing moves, against the sheet as it stands after each step — a rule may
 * change what the sheet says. The form goes first: one that ends at 0 hit points hands the
 * character's own back, and concentration is then asked of those. The character in the outcome is
 * the one it was given when there is nothing to do.
 */
/** What settling says when a state took the character's concentration. */
export const CONCENTRATION_ENDED_NOTICE = 'combat.notice.concentrationEnded';

export function settlePlay(character: Character, ctx: PlayContext): PlayOutcome {
	let settling = character;
	const notices: PlayNotice[] = [];
	for (let pass = 0; pass < SETTLE_PASSES; pass++) {
		const sheet = ctx.derive(settling);
		const formed = endFinishedForm(settling, sheet);
		notices.push(...formed.notices);
		const unbroken =
			formed.character === settling ? endBrokenConcentration(settling, sheet) : formed.character;
		// the spell a drop to 0, a Rage or an Incapacitated state took is named: all the screen shows
		// is a chip gone, and the player has to know what to stop describing (P38)
		const lost = settling.play.concentration;
		if (lost && unbroken !== formed.character && !unbroken.play.concentration)
			notices.push({
				text: { key: CONCENTRATION_ENDED_NOTICE },
				rows: { spell: lost },
				kind: LOG_KIND.concentration,
			});
		const stated = unbroken === settling ? endStatedEffects(settling, sheet, ctx.graph) : unbroken;
		const ended = stated === settling ? adoptSharedItemCount(settling, sheet) : stated;
		const next = ended === settling ? settleHitPoints(settling, sheet) : ended;
		if (next === settling) break;
		settling = next;
	}
	return { ...quietly(settling), notices };
}

/**
 * A count kept under a carried item's bare pool id, from when every copy of the item shared one, is
 * moved onto the first copy carried: that copy's charges are what the shared count was spending.
 */
function adoptSharedItemCount(character: Character, sheet: CharacterSheet): Character {
	const spent = character.play.resourcesSpent;
	const owned = sheet.resources.filter(
		(pool) =>
			pool.pool !== undefined &&
			Object.hasOwn(spent, pool.pool) &&
			!sheet.resources.some((other) => other.id === pool.pool),
	);
	if (!owned.length) return character;
	const shared = new Set(owned.map((pool) => pool.pool));
	const resourcesSpent = Object.fromEntries(
		Object.entries(spent).filter(([key]) => !shared.has(key)),
	);
	for (const pool of owned)
		if (pool.pool !== undefined && shared.delete(pool.pool) && !Object.hasOwn(spent, pool.id))
			resourcesSpent[pool.id] = spent[pool.pool] ?? 0;
	return { ...character, play: { ...character.play, resourcesSpent } };
}

/** An action's result with the rules that follow it applied. */
export function settled(outcome: PlayOutcome, ctx: PlayContext): PlayOutcome {
	const after = settlePlay(outcome.character, ctx);
	if (after.character === outcome.character) return outcome;
	return {
		...outcome,
		character: after.character,
		notices: [...outcome.notices, ...after.notices],
	};
}
