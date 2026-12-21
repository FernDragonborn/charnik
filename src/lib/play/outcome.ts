/*
 * What a play-state action is handed and what it hands back.
 *
 * An action is a pure function: it takes the character and the intent, returns the character that
 * results, and touches nothing else. So what it would have DONE to the world around it — a line in
 * the roll log, a notice — comes back as data for the caller to carry out, and a caller with no
 * screen (a node test, an input that is not a click) gets the same character the sheet does.
 */
import type { Character } from '#lib/character/schema.ts';
import type { CharacterSheet } from '#lib/character/derive.ts';
import type { ContentGraph } from '#lib/content/loader.ts';
import type { Rng, Rolled } from '#lib/rules/dice.ts';
import type { RollName } from '#lib/combat/roll.ts';
import type { Said } from '#lib/util/say.ts';
import type { LogKind } from '#lib/character/log-kind.ts';

/** What an action reads besides the character. */
export interface PlayContext {
	/**
	 * The sheet of a character as it stands. A function rather than a value because an action can
	 * change what the sheet says in the middle of itself: a hit that breaks a form is finished against
	 * the character's own hit-point maximum, not the form's.
	 */
	derive(character: Character): CharacterSheet;
	/** The loaded content, for a rule that is a row's own column (the height of the exhaustion
	 *  ladder) rather than something the sheet already states. */
	graph: ContentGraph;
	/** The reader's language, for the one thing an action bakes into play-state as words: the label
	 *  an effect is listed under when its own row can no longer be found. */
	locale: string;
	/** The dice. Seeded in a test; the host's own otherwise. */
	rng?: Rng;
}

/** One line for the roll log: a marker, or a roll when the action made one. */
export interface PlayLogLine {
	name: RollName;
	rolled?: Rolled;
	/** The roll's result is already said where the player is looking — the hit-point block lights
	 *  the death save it was — so the host records it and raises no card over that place. */
	quiet?: true;
	/** What kind of line it is. Absent is a `roll`. */
	kind?: LogKind;
}

/** Something to tell the player: a catalog sentence, or a row's own words as they are. A
 *  description may be several sentences, said one after another. `rows` are content refs the
 *  sentences name — the value of that name is the row's own name in the reader's language, which
 *  only the caller has. */
export interface PlayNotice {
	text: Said;
	description?: Said | readonly Said[];
	rows?: Record<string, string>;
	/** The change this notice reports, when it reports one — its line in the log is then that kind,
	 *  and the host does not log the same change a second time from the state it sees move. Absent is
	 *  a `notice`: a refusal, a reminder, anything that changed nothing. */
	kind?: LogKind;
	/** A further act the notice offers as its button — what an item becomes of at its last charge.
	 *  Offered, never applied: the player presses it or lets the notice go. */
	offer?: { label: Said; act: (character: Character, ctx: PlayContext) => PlayOutcome };
}

/** What a request in `asks` is for. */
export const PLAY_REQUEST = {
	attack: 'attack',
	form: 'form',
	cast: 'cast',
	weapon: 'weapon',
	slot: 'slot',
	amount: 'amount',
	confirmSpend: 'confirm_spend',
	pickAttack: 'pick_attack',
} as const;

/**
 * Something an action needs from its host before, or instead of, finishing.
 *
 * A strike and a cast's rolls are ROLLS, and a roll the player may build in the dice tray is the
 * host's to make: the action has paid for it, and nothing about the result lands in play-state.
 * Which stat block a form takes, which slot pays for an option, and which weapon a spell is laid
 * on, are QUESTIONS, asked before
 * anything is paid — the action is called again with the answer.
 */
type PlayRequest =
	| {
			kind: typeof PLAY_REQUEST.attack;
			weapon: string;
			count: number;
			name: string;
			reaction?: boolean;
	  }
	| { kind: typeof PLAY_REQUEST.form; form: string }
	| {
			kind: typeof PLAY_REQUEST.cast;
			spell: string;
			ritual: boolean;
			slotLevel: number;
			/** An item's own save DC, said with the cast in place of the caster's. */
			dc?: number;
	  }
	| { kind: typeof PLAY_REQUEST.weapon; spell: string }
	/** Which spell slot an option is paid with, where more than one level has a slot left. */
	| { kind: typeof PLAY_REQUEST.slot; levels: number[] }
	/** How many uses an option with a cost of `x` spends, up to what its pool has left. */
	| { kind: typeof PLAY_REQUEST.amount; max: number }
	| { kind: typeof PLAY_REQUEST.confirmSpend; total: number }
	| {
			kind: typeof PLAY_REQUEST.pickAttack;
			choices: { id: string; name: string; nameKey?: string }[];
	  };

/** A concentration save a hit has made due: the damage that made it due, the DC that damage sets,
 *  and the spell it is owed for. The damage is kept because two of these may turn out to be ONE hit
 *  of two types, and then the DC is the sum's. */
export interface OwedConcentrationSave {
	dc: number;
	damage: number;
	spell: string;
}

export interface PlayOutcome {
	character: Character;
	/** In the order they happened. */
	log: PlayLogLine[];
	notices: PlayNotice[];
	/** Present when the action left a concentration save owed. It is not play-state: it does not
	 *  survive a reload, and the player may wave it off. */
	concentrationSave?: OwedConcentrationSave;
	/** What the host is asked to do now that the action has done its part. */
	asks?: PlayRequest[];
	/** The damage a hit carried PAST 0 hit points, when it drove the character to 0 or found them
	 *  there — what a later "that was one blow" adds up against the maximum. Absent for a hit that
	 *  left hit points standing. */
	pastZero?: number;
	/** The player may take this act back at once: a rest, a new day, a row
	 *  dropped. The host offers Undo, which applies the act's delta in reverse. */
	undoable?: true;
	/** The action did not happen — the pool was empty, the option is not offered — and the character
	 *  is the one it was given. An action is all-or-nothing, so a caller with a further step to take
	 *  reads this before taking it. */
	refused?: true;
}

/** An outcome that says nothing beyond the character. */
export const quietly = (character: Character): PlayOutcome => ({
	character,
	log: [],
	notices: [],
});

/**
 * One action after another on the same character, as one outcome: the second starts from what the
 * first left, and what both said is kept in order. A refused first step is where it ends.
 */
export function chain(
	first: PlayOutcome,
	next: (character: Character) => PlayOutcome,
): PlayOutcome {
	if (first.refused) return first;
	const second = next(first.character);
	const owed = second.concentrationSave ?? first.concentrationSave;
	const asks = [...(first.asks ?? []), ...(second.asks ?? [])];
	return {
		character: second.character,
		log: [...first.log, ...second.log],
		notices: [...first.notices, ...second.notices],
		...(owed ? { concentrationSave: owed } : {}),
		...(asks.length ? { asks } : {}),
		...(first.undoable || second.undoable ? { undoable: true as const } : {}),
	};
}

/**
 * Write an action's result into the character object the sheet is holding.
 *
 * In place, because that object is the reactive one: every panel reads it, and replacing it would
 * re-derive and re-render the whole sheet for a change of three hit points. An action shares what it
 * did not change, so assigning each key of the build and the play-state back writes only the ones
 * that moved.
 */
export function adoptCharacter(held: Character, next: Character): void {
	if (next === held) return;
	Object.assign(held.play, next.play);
	Object.assign(held.build, next.build);
	Object.assign(held, { ...next, play: held.play, build: held.build });
}
