import { describe, expect, it } from 'vitest';
import type { RosterEntry } from '#lib/character/repository.ts';
import { sitAsOrder } from './sit-as-order';

const entry = (id: string, name: string, error?: string): RosterEntry => ({
	id,
	name,
	level: 1,
	classes: '',
	...(error ? { error } : {}),
});
const roster = [
	entry('z', 'Zed'),
	entry('a', 'Amra'),
	entry('m', 'Mira'),
	entry('k', 'Karroth'),
	entry('x', 'Broken', 'unreadable'),
];

describe('sitAsOrder', () => {
	it('puts the open character first, the recent ones next, the rest by name', () => {
		expect(sitAsOrder(roster, 'm', ['z', 'm', 'k'], 'en').map((e) => e.id)).toEqual([
			'm',
			'z',
			'k',
			'a',
		]);
	});
	it('leaves out a save that does not read', () => {
		expect(sitAsOrder(roster, null, [], 'en').map((e) => e.id)).toEqual(['a', 'k', 'm', 'z']);
	});
});
