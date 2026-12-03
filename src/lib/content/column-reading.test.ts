import { describe, expect, it } from 'vitest';
import { loadPacks } from '../../test-support/real-content';
import { columnHidden, columnWords, subclassFeatureWords } from './column-reading';

describe('an article reads a column as words, not cells (audit-ui B1, C4)', () => {
	it('says abilities and skills by their catalog word, rows by their name, a spell with its level', async () => {
		const graph = await loadPacks('srd-2014');
		const tiefling = graph.list('species').find((r) => r.id === 'tiefling');
		if (!tiefling) throw new Error('the shipped pack has no tiefling');
		const words = (column: string, cell: string) =>
			columnWords(column, cell, { from: tiefling, graph, locale: 'en' })?.values?.items;
		expect(words('saves', 'int,wis')).toEqual({
			words: [
				{ catalog: 'abilityName', id: 'int' },
				{ catalog: 'abilityName', id: 'wis' },
			],
		});
		expect(words('spells', 'thaumaturgy,hellish_rebuke@3')).toEqual({
			words: ['Thaumaturgy', 'Hellish Rebuke (3)'],
		});
		expect(words('language_grants', 'common,any')).toEqual({
			words: ['Common', { catalog: 'contentValue', id: 'ofChoice' }],
		});
		expect(words('speed', '30')).toBeUndefined();
	});

	it('leaves the engine plumbing out', () => {
		expect(columnHidden('option_of')).toBe(true);
		expect(columnHidden('hit_die')).toBe(false);
	});

	it('a subclass says what it is by its features, in level order', async () => {
		const graph = await loadPacks('srd-2024');
		const berserker = graph.list('subclass').find((r) => r.id === 'path_of_the_berserker');
		if (!berserker) throw new Error('the shipped pack has no Berserker');
		const said = subclassFeatureWords(berserker, graph, 'en');
		expect(said?.fallback?.startsWith('Frenzy (3)')).toBe(true);
	});
});
