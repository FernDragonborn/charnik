import { describe, it, expect } from 'vitest';
import {
	distinctValues,
	filtersFor,
	groupingsFor,
	groupRows,
	matchesPicks,
	togglePick,
	valueLabel,
} from './grouping';
import { loadPacks } from '../../test-support/real-content';
import { row } from './test-utils';

describe('groupingsFor', () => {
	it('appends Source + A–Z and never duplicates Source', () => {
		expect(groupingsFor('spell').map((g) => g.key)).toEqual(['level', 'school', 'source', 'none']);
		expect(groupingsFor('background').map((g) => g.key)).toEqual(['source', 'none']);
	});
});

describe('filtersFor', () => {
	it('asks a spell its class and level first, and every type its source last', () => {
		expect(filtersFor('spell').map((f) => f.key)).toEqual([
			'spell_class',
			'level',
			'spell_trait',
			'school',
			'source',
		]);
		expect(filtersFor('background').map((f) => f.key)).toEqual(['source']);
	});
});

describe('picks', () => {
	const spell = (level: string, traits: { concentration?: boolean; ritual?: boolean } = {}) =>
		row({ level, school: 'evocation', ...traits });
	it('takes any value of one facet and all the facets together', () => {
		const picks = { level: ['1', '3'], school: ['evocation'] };
		expect(matchesPicks(spell('3'), picks)).toBe(true);
		expect(matchesPicks(spell('2'), picks)).toBe(false);
		expect(matchesPicks(spell('3'), { ...picks, school: ['abjuration'] })).toBe(false);
		expect(matchesPicks(spell('2'), {})).toBe(true);
	});
	it('asks for a spell with both traits when both are picked', () => {
		const both = { spell_trait: ['concentration', 'ritual'] };
		expect(matchesPicks(spell('1', { concentration: true }), both)).toBe(false);
		expect(matchesPicks(spell('1', { concentration: true, ritual: true }), both)).toBe(true);
	});
	it('takes a value on and off, and forgets an emptied facet', () => {
		const one = togglePick({}, 'level', '1');
		expect(togglePick(one, 'level', '2')).toEqual({ level: ['1', '2'] });
		expect(togglePick(one, 'level', '1')).toEqual({});
	});
	it('orders challenge ratings as numbers', () => {
		const rated = ['10', '1/4', '1', '1/8'].map((cr) => row({ cr }));
		expect(distinctValues(rated, 'cr')).toEqual(['1/8', '1/4', '1', '10']);
	});
	it('finds the spells of a class through the shipped lists', async () => {
		const graph = await loadPacks('srd-2024');
		const wizard = graph
			.list('spell')
			.filter((r) => matchesPicks(r, { spell_class: ['wizard'], level: ['3'] }, graph))
			.map((r) => r.id);
		expect(wizard).toContain('fireball');
		expect(wizard).not.toContain('revivify');
	});
});

describe('distinctValues', () => {
	it('collects distinct non-empty values, numerically sorted', () => {
		const rows = [
			row({ school: 'evocation' }),
			row({ school: 'abjuration' }),
			row({ school: 'evocation' }),
			row({ school: '' }),
		];
		expect(distinctValues(rows, 'school')).toEqual(['abjuration', 'evocation']);
	});
});

/** A catalog that answers every key with it, so these assert WHICH sentence a bucket asks for
 *  rather than the English in it. */
const t = (key: string, o?: { values?: Record<string, string | number> }) =>
	`«${key.split('.').pop()}${o?.values ? `:${Object.values(o.values).join(',')}` : ''}»`;

describe('groupRows', () => {
	it('A–Z (key "none") is one bucket sorted by name', () => {
		const g = groupRows([row({ name_en: 'Bless' }), row({ name_en: 'Aid' })], 'none', {
			type: 'spell',
			t,
		});
		expect(g).toHaveLength(1);
		expect(g[0]!.rows.map((r) => r.data.name_en)).toEqual(['Aid', 'Bless']);
	});

	it('spell levels: Cantrips first, then ordinal labels in numeric order', () => {
		const g = groupRows(
			[
				row({ name_en: 'Fireball', level: '3' }),
				row({ name_en: 'Fire Bolt', level: '0' }),
				row({ name_en: 'Bless', level: '1' }),
			],
			'level',
			{ type: 'spell', t },
		);
		expect(g.map((x) => x.label)).toEqual(['«cantrips»', '«group:1»', '«group:3»']);
	});

	it('monster CR sorts fractional before whole', () => {
		const g = groupRows(
			[
				row({ name_en: 'A', cr: '2' }, 'monster'),
				row({ name_en: 'B', cr: '1/4' }, 'monster'),
				row({ name_en: 'C', cr: '1/2' }, 'monster'),
			],
			'cr',
			{ type: 'monster', t },
		);
		expect(g.map((x) => x.label)).toEqual(['«groupCR:1/4»', '«groupCR:1/2»', '«groupCR:2»']);
	});

	it('groups by source tag when key = source', () => {
		const g = groupRows(
			[row({ name_en: 'A' }, 'spell', 'Homebrew'), row({ name_en: 'B' }, 'spell', 'SRD 5.2.1')],
			'source',
			{ type: 'spell', t },
		);
		expect(g.map((x) => x.rows.length)).toEqual([1, 1]);
	});
});

describe('valueLabel', () => {
	it('says a vocabulary value by its catalog word and leaves data as written', () => {
		const said = (key: string, o?: { default?: string }) => `${key}|${o?.default ?? ''}`;
		expect(valueLabel('very_rare', 'rarity', { type: 'item', t: said })).toBe(
			'itemRarity.very_rare|Very Rare',
		);
		expect(valueLabel('Evocation', 'school', { type: 'spell', t: said })).toBe(
			'spellSchool.evocation|Evocation',
		);
		expect(valueLabel('epic_boon', 'category', { type: 'feat', t: said })).toBe(
			'featCategory.epic_boon|Epic Boon',
		);
		expect(valueLabel('humanoid', 'creature_type', { type: 'monster', t: said })).toBe('Humanoid');
	});
});
