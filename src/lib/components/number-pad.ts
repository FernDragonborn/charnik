/*
 * The number pad's arithmetic (`NumberPad.svelte`, `internals/ui.md` ▸ A narrow window): what each
 * key does to what the pad has typed. Pure, so the pad on the hit points, the purse and the tray all
 * count the same way. The typed text is kept rather than the number, because a sign pressed before
 * any digit is something to show and keep, and a number has no "minus nothing".
 */

/** The keys that are not digits. `sign` stands where `clear` does on a pad whose amount may be
 *  negative, as the tray's modifier is. */
export const PAD_KEY = { clear: 'clear', back: 'back', sign: 'sign' } as const;
export type PadKey = (typeof PAD_KEY)[keyof typeof PAD_KEY] | `${number}`;

/** Past this many digits the pad takes no more: no amount the table says is longer. */
export const PAD_DIGITS = 5;

const MINUS = '-';

/**
 * What the pad has typed after one key. `fresh` is an amount the pad opened with and nothing has
 * been pressed since: a digit replaces it rather than extending it, as typing over a selected field
 * does.
 */
export function pressPadKey(typed: string, key: PadKey, fresh: boolean): string {
	if (key === PAD_KEY.clear) return '';
	const negative = typed.startsWith(MINUS);
	const digits = fresh ? '' : typed.replace(MINUS, '');
	if (key === PAD_KEY.sign) return negative ? typed.slice(1) : MINUS + typed;
	const sign = negative ? MINUS : '';
	if (key === PAD_KEY.back) return sign + digits.slice(0, -1);
	if (digits.length >= PAD_DIGITS) return typed;
	return sign + (digits === '0' ? '' : digits) + key;
}

/** The number typed; nothing, or a sign alone, is 0. */
export const padAmount = (typed: string): number => Number(typed.replace(/^-$/, '')) || 0;

/** The typed amount as the readout says it, the sign included when the pad has one. */
export const padText = (typed: string, signed: boolean): string => {
	const digits = typed.replace(MINUS, '') || '0';
	if (!signed) return digits;
	return `${typed.startsWith(MINUS) ? '−' : '+'}${digits}`;
};
