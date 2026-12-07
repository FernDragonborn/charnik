import { describe, expect, it } from 'vitest';
import { PAD_DIGITS, PAD_KEY, padAmount, padText, pressPadKey, type PadKey } from './number-pad.ts';

const KEYS: Record<string, PadKey> = { '<': PAD_KEY.back, '±': PAD_KEY.sign, C: PAD_KEY.clear };
const typeKeys = (keys: string, from = '', fresh = true): string =>
	[...keys].reduce(
		(typed, key, index) =>
			pressPadKey(typed, KEYS[key] ?? (key as `${number}`), fresh && index === 0),
		from,
	);

describe('number pad', () => {
	it('replaces the amount it opened with, then extends it', () => {
		expect(typeKeys('12', '7')).toBe('12');
		expect(typeKeys('12', '7', false)).toBe('712');
	});

	it('deletes the last digit and clears', () => {
		expect(typeKeys('123<')).toBe('12');
		expect(typeKeys('45C')).toBe('');
		expect(padAmount('')).toBe(0);
	});

	it('keeps a sign pressed before the first digit', () => {
		expect(padAmount(typeKeys('±2'))).toBe(-2);
		expect(padAmount(typeKeys('2±'))).toBe(-2);
		expect(padAmount(typeKeys('2±±'))).toBe(2);
		expect(padText(typeKeys('±'), true)).toBe('−0');
		expect(padAmount(typeKeys('±'))).toBe(0);
		expect(padText('3', true)).toBe('+3');
		expect(padText('', false)).toBe('0');
	});

	it('drops a leading zero and takes no digit past the longest amount', () => {
		expect(typeKeys('05')).toBe('5');
		const longest = '9'.repeat(PAD_DIGITS);
		expect(typeKeys('1', longest, false)).toBe(longest);
	});
});
