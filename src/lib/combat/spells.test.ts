import { describe, expect, it } from 'vitest';
import { atHand, type SpellRow } from './spells.ts';

type Row = Pick<SpellRow, 'level' | 'prepState' | 'ritualCast' | 'ref'>;
const spell = (ref: string, over: Partial<Row> = {}): Row => ({
	ref,
	level: 1,
	prepState: '',
	ritualCast: false,
	...over,
});
const shown = (rows: Row[], pinned: readonly string[] = []) =>
	rows.filter((row) => atHand(row, rows, (ref) => pinned.includes(ref))).map(({ ref }) => ref);

describe('what the play list shows while nothing is being prepared', () => {
	it('is what can be cast as things stand, and what is pinned', () => {
		const rows = [
			spell('cantrip', { level: 0 }),
			spell('prepared', { prepState: 'on' }),
			spell('granted', { prepState: 'always' }),
			spell('ritual from the book', { ritualCast: true }),
			spell('pinned'),
			spell('left in the book'),
		];
		expect(shown(rows, ['pinned'])).toEqual(rows.slice(0, 5).map(({ ref }) => ref));
	});

	it('is every spell when none is prepared, rather than a list that does not say why it is empty', () => {
		const rows = [spell('cantrip', { level: 0, prepState: 'always' }), spell('a'), spell('b')];
		expect(shown(rows)).toEqual(['cantrip', 'a', 'b']);
	});
});
