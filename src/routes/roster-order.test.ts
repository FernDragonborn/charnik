import { describe, expect, it } from 'vitest';
import { ROSTER_SORT, rosterInOrder } from './roster-order';

const entry = (id: string, name: string, level: number, classes = '') => ({
	id,
	name,
	level,
	classes,
});
const roster = [
	entry('a', 'Arwen', 3, 'ranger 3'),
	entry('b', 'Bors', 7, 'fighter 7'),
	entry('c', 'Cael', 3, 'wizard 3'),
];
const names = (list: { name: string }[]) => list.map((e) => e.name);

describe('the roster in the order the player asks for', () => {
	it('puts the characters opened lately first, then the rest by name', () => {
		expect(names(rosterInOrder(roster, '', ROSTER_SORT.recent, ['c']))).toEqual([
			'Cael',
			'Arwen',
			'Bors',
		]);
	});
	it('orders by level, highest first, and by name within a level', () => {
		expect(names(rosterInOrder(roster, '', ROSTER_SORT.level, []))).toEqual([
			'Bors',
			'Arwen',
			'Cael',
		]);
	});
	it('finds by a name or a class, ignoring case', () => {
		expect(names(rosterInOrder(roster, 'WIZ', ROSTER_SORT.name, []))).toEqual(['Cael']);
		expect(names(rosterInOrder(roster, 'bo', ROSTER_SORT.name, []))).toEqual(['Bors']);
	});
});
