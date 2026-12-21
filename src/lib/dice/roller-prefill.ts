/*
 * A roll the app already knows about — an attack row, a spell — as the tray's lines. Pure: the tray
 * (`dice-tray.svelte.ts`) takes these lines and owns what follows, the caret and the drafts.
 */
import { dealsDamage, type DamagePartSpec } from '#lib/combat/roll.ts';
import {
	ADVANTAGE_MODE,
	type AdvantageMode,
	type BonusDie,
	type DieMods,
} from '#lib/rules/dice.ts';
import type { SaidValue } from '#lib/util/say.ts';
import { ROLLER_ROLE, emptyLine, pillsFromPool, type RollerLine } from './roller';

/** What a caller hands the tray to build a roll it already knows about (an attack row, a spell).
 *  Both halves are optional and independent: a check is a test with no damage, a Fireball is damage
 *  with no test — the target saves, not you (§3). */
export interface RollerPrefill {
	label: string;
	/** The catalog key for `label`, carried straight through to the entries `roll()` answers with —
	 *  the dice tray has no locale and never turns it into a word. */
	labelKey?: string;
	/** ICU values for `labelKey` — a numbered strike's "1 of 2", a content row's own name. Carried for
	 *  the same reason the key is: without them the recorded row asks the catalog for a numbering frame
	 *  with no numbers in it. */
	labelValues?: Record<string, SaidValue>;
	test?: {
		dice: Record<number, number>;
		mod: number;
		advantage?: AdvantageMode;
		laterAdvantage?: number;
		/** reroll / bounds that ride the pool's own dice (GWF, Reliable Talent). */
		mods?: DieMods;
		/** Signed effect dice (Bless +1d4). They arrive without the effect's NAME — see
		 *  `pillsFromPool` — but they arrive, which is more than the old tray managed. */
		bonusDice?: BonusDie[];
	};
	damage?: DamagePartSpec[];
	/** How many instances the ACTION fires — Eldritch Blast's beams. It belongs to the action and not
	 *  to its test half, because a damage-only spell can fire N times too (`roll()` reads the count
	 *  off whichever line carries it). It arrives as the same `×N` pill a person types, so the count
	 *  is visible and editable rather than a hidden multiplier. */
	times?: number;
	/** Provenance recorded with the roll — an upcast's "8d6 base + 1d6 @ slot 4". */
	note?: string;
}

/** The test half as its line: the pool's dice and modifier, and the mode it starts in. */
export const testLineOf = (test: NonNullable<RollerPrefill['test']>): RollerLine => ({
	...emptyLine(ROLLER_ROLE.test),
	pills: pillsFromPool(test.dice, test.mod, {
		...(test.mods ? { mods: test.mods } : {}),
		...(test.bonusDice?.length ? { bonusDice: test.bonusDice } : {}),
	}),
	advantage: test.advantage ?? ADVANTAGE_MODE.neither,
});

/** The damage half as its line, or null when no part deals any. */
export function damageLineOf(parts: DamagePartSpec[]): RollerLine | null {
	const real = parts.filter((p) => dealsDamage([p])); // one predicate, not two spellings of it
	if (!real.length) return null;
	return {
		...emptyLine(ROLLER_ROLE.damage),
		pills: real.flatMap((p) =>
			pillsFromPool(p.dice, p.mod, {
				...(p.type ? { type: p.type } : {}),
				...(p.mods ? { mods: p.mods } : {}),
				...(p.bonusDice?.length ? { bonusDice: p.bonusDice } : {}),
			}),
		),
	};
}
