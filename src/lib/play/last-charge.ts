/*
 * What an item does when its pool reaches 0 — `on_event:last_charge:[chance:<dice><cmp><n>:]<outcome>`.
 * A wand that crumbles on a 1, a staff that becomes a quarterstaff, a staff that regains charges on
 * a 20. The chance is rolled into the log; the outcome is OFFERED, never applied: the toast carries
 * it as a button, and the log's take-back undoes it like any other act.
 */
import { PLAY_EVENT } from '#lib/effects/token-parser.ts';
import { rollFormula } from '#lib/rules/dice.ts';
import { countAt } from '#lib/util/records.ts';
import type { Character } from '#lib/character/schema.ts';
import type { CharacterSheet } from '#lib/character/derive.ts';
import { dropItem, replaceItem } from './inventory';
import { chain, quietly, type PlayContext, type PlayNotice, type PlayOutcome } from './outcome';
import { settled } from './settle';

/** What an item can become of when its last charge goes. An open list: a word not here is shown as
 *  the hook's text and offers nothing. */
export const LAST_CHARGE_OUTCOME = {
	destroyed: 'destroyed',
	becomes: 'becomes',
	regain: 'regain',
} as const;
type LastChargeOutcome = (typeof LAST_CHARGE_OUTCOME)[keyof typeof LAST_CHARGE_OUTCOME];
const OUTCOMES = new Set<string>(Object.values(LAST_CHARGE_OUTCOME));
const isOutcome = (word: string): word is LastChargeOutcome => OUTCOMES.has(word);

const CHANCE = 'chance';
/** `1d20==1` — the guards' operators, two-character ones first so `<=` is not read as `<`. */
const CHANCE_PATTERN = /^([^<>=!]+?)(<=|>=|==|!=|<|>)(-?\d+)$/;

type Comparison = '<' | '<=' | '>' | '>=' | '==' | '!=';
const COMPARE: Record<Comparison, (a: number, b: number) => boolean> = {
	'<': (a, b) => a < b,
	'<=': (a, b) => a <= b,
	'>': (a, b) => a > b,
	'>=': (a, b) => a >= b,
	'==': (a, b) => a === b,
	'!=': (a, b) => a !== b,
};
const isComparison = (op: string): op is Comparison => Object.hasOwn(COMPARE, op);

/** A hook's action, read: the chance it waits on, if any, and the outcome it offers. */
export interface LastChargeHook {
	chance?: { dice: string; comparison: Comparison; against: number };
	outcome: LastChargeOutcome;
	arg: string;
}

/** Read a `last_charge` action; null when it names no outcome this app offers. */
export function readLastCharge(action: string): LastChargeHook | null {
	let rest = action.trim();
	let chance: LastChargeHook['chance'];
	if (rest.startsWith(`${CHANCE}:`)) {
		const body = rest.slice(CHANCE.length + 1);
		const sep = body.indexOf(':');
		const match = CHANCE_PATTERN.exec(sep === -1 ? body : body.slice(0, sep));
		if (!match || sep === -1) return null;
		const [, dice = '', op = '', against = ''] = match;
		if (!isComparison(op)) return null;
		chance = { dice: dice.trim(), comparison: op, against: Number(against) };
		rest = body.slice(sep + 1);
	}
	const sep = rest.indexOf(':');
	const word = sep === -1 ? rest : rest.slice(0, sep);
	const arg = sep === -1 ? '' : rest.slice(sep + 1).trim();
	if (!isOutcome(word)) return null;
	if (word !== LAST_CHARGE_OUTCOME.destroyed && !arg) return null;
	return { ...(chance ? { chance } : {}), outcome: word, arg };
}

/** The act a hook's button runs on the copy it belongs to. */
function outcomeAct(
	hook: LastChargeHook,
	at: { entry: string; pool: string; into: string | null },
): (character: Character, ctx: PlayContext) => PlayOutcome {
	switch (hook.outcome) {
		case LAST_CHARGE_OUTCOME.destroyed:
			return (character, ctx) => dropItem(character, { row: at.entry }, ctx);
		case LAST_CHARGE_OUTCOME.becomes:
			return (character, ctx) =>
				at.into
					? replaceItem(character, { row: at.entry, item: at.into }, ctx)
					: quietly(character);
		case LAST_CHARGE_OUTCOME.regain:
			return (character, ctx) => {
				const rolled = rollFormula(hook.arg, ctx.rng);
				const spent = countAt(character.play.resourcesSpent, at.pool);
				const resourcesSpent = {
					...character.play.resourcesSpent,
					[at.pool]: Math.max(0, spent - rolled.total),
				};
				return settled(
					{
						character: { ...character, play: { ...character.play, resourcesSpent } },
						log: [{ name: { key: REGAIN_ROLL, text: 'Charges regained' }, rolled }],
						notices: [],
						undoable: true,
					},
					ctx,
				);
			};
	}
}

const REGAIN_ROLL = 'combat.lastCharge.regainRoll';

/**
 * The `last_charge` hooks of every item copy whose pool an action just spent to its end: each one's
 * chance rolled into the log, and its outcome offered. `before` is the character the action was
 * handed, so a pool already empty before it does not fire again.
 */
export function afterLastCharge(
	before: Character,
	outcome: PlayOutcome,
	sheet: CharacterSheet,
	ctx: PlayContext,
): PlayOutcome {
	const after = outcome.character;
	if (!after.play.autoCalc || outcome.refused) return outcome;
	const left = (character: Character, id: string, max: number) =>
		max - Math.min(countAt(character.play.resourcesSpent, id), max);
	const emptied = sheet.resources.filter(
		(pool) =>
			pool.origin !== undefined &&
			left(before, pool.id, pool.max) > 0 &&
			left(after, pool.id, pool.max) <= 0,
	);
	return emptied.reduce<PlayOutcome>(
		(sofar, pool) =>
			sheet.facts.onEvent
				.filter((hook) => hook.event === PLAY_EVENT.lastCharge && hook.origin === pool.origin)
				.reduce<PlayOutcome>(
					(running, hook) =>
						chain(running, (character) =>
							offerOutcome(character, {
								source: hook.source,
								action: hook.action,
								entry: pool.origin ?? '',
								pool: pool.id,
								ctx,
							}),
						),
					sofar,
				),
		outcome,
	);
}

/** One hook fired: its chance rolled, and — when it comes up — its outcome offered. */
function offerOutcome(
	character: Character,
	fired: { source: string; action: string; entry: string; pool: string; ctx: PlayContext },
): PlayOutcome {
	const hook = readLastCharge(fired.action);
	if (!hook) return quietly(character);
	// what it becomes is a row of the pack the item came from
	const carried = character.build.inventory.find((entry) => entry.iid === fired.entry);
	const source = carried ? fired.ctx.graph.get(carried.item)?.source : undefined;
	const into =
		hook.outcome === LAST_CHARGE_OUTCOME.becomes && source !== undefined
			? `item:${source}:${hook.arg}`
			: null;
	const roll = hook.chance ? rollFormula(hook.chance.dice, fired.ctx.rng) : null;
	const log = roll
		? [
				{
					name: {
						key: 'combat.lastCharge.chanceRoll',
						text: `${fired.source}: last charge`,
						values: { name: fired.source },
					},
					rolled: roll,
				},
			]
		: [];
	const comesUp =
		!hook.chance ||
		(roll !== null && COMPARE[hook.chance.comparison](roll.total, hook.chance.against));
	const notice: PlayNotice = {
		text: { key: `combat.lastCharge.${hook.outcome}`, values: { name: fired.source } },
		...(into ? { rows: { into } } : {}),
		offer: {
			label: { key: `combat.lastCharge.${hook.outcome}Button` },
			act: outcomeAct(hook, { ...fired, into }),
		},
	};
	return { ...quietly(character), log, notices: comesUp ? [notice] : [] };
}
