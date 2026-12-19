/* audit-dec-18 M4: a number past the save's range was stored, and every later save was refused */
import { describe, expect, it } from 'vitest';
import { characterSchema, newCharacter } from '#lib/character/schema.ts';
import { setCoin } from './inventory';
import { storedCount } from './stored-count';

describe('a count as the save holds it', () => {
	it('is whole, from 0 to the largest safe integer', () => {
		expect(storedCount(Number('1e400'))).toBe(Number.MAX_SAFE_INTEGER);
		expect(storedCount(2 ** 70)).toBe(Number.MAX_SAFE_INTEGER);
		expect(storedCount(-3)).toBe(0);
		expect(storedCount(Number.NaN)).toBe(0);
		expect(storedCount(2.6)).toBe(3);
	});

	it('a purse told 1e400 gold still saves', () => {
		const c = newCharacter('probe', 'Probe', '5.5e');
		const rich = setCoin(c, { coin: 'gp', count: Number('1e400') }).character;
		expect(characterSchema.safeParse(rich).success).toBe(true);
	});
});
