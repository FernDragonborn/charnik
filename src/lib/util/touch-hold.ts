/*
 * How long a finger holds before a row is taken, as the player's setting (Settings ▸ General): the web
 * cannot read the machine's own long-press delay — there is no API — so the player says it. The long
 * and short lengths are Android's own (Accessibility ▸ Touch & hold delay); standard is a little past
 * the 500ms native long-press, so a hold meant for the system's own menu is not taken from it.
 */

/** An open enum, not a number field: a fourth length is a new case, never a typed value. */
export const TOUCH_HOLD = { short: 'short', standard: 'standard', long: 'long' } as const;
export type TouchHold = (typeof TOUCH_HOLD)[keyof typeof TOUCH_HOLD];
export const TOUCH_HOLD_CHOICES: readonly TouchHold[] = Object.values(TOUCH_HOLD);

const TOUCH_HOLD_LENGTH_MS: Readonly<Record<TouchHold, number>> = {
	short: 300,
	standard: 550,
	long: 1500,
};

/** A save holding a length this build does not know reads as standard. */
export const touchHoldLengthMs = (hold: string): number =>
	TOUCH_HOLD_LENGTH_MS[hold as TouchHold] ?? TOUCH_HOLD_LENGTH_MS.standard;
