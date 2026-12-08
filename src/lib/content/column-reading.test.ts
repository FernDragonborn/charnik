import { describe, expect, it } from 'vitest';
import { loadPacks } from '../../test-support/real-content';
import { columnHidden, columnWords, subclassFeatureWords } from './column-reading';

describe('an article reads a column as words, not cells', () => {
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

	it("says a class's proficiencies as words, and an either-or prerequisite with the reader's or", async () => {
		const graph = await loadPacks('srd-2024');
		const fighter = graph.list('class').find((r) => r.id === 'fighter');
		if (!fighter) throw new Error('the shipped pack has no fighter');
		const said = (column: 'weapon_profs' | 'armor_profs' | 'multiclass_prereq') =>
			columnWords(column, fighter.data[column], { from: fighter, graph, locale: 'en' });
		expect(said('weapon_profs')?.fallback).toBe('simple, martial');
		expect(said('armor_profs')?.values?.items).toEqual({
			words: ['light', 'medium', 'heavy', 'shield'].map((id) => ({ catalog: 'armorCategory', id })),
		});
		expect(said('multiclass_prereq')?.values?.items).toEqual({
			words: [
				{
					either: [
						{ catalog: 'abilityName', id: 'str' },
						{ catalog: 'abilityName', id: 'dex' },
					],
				},
			],
		});
		expect(said('multiclass_prereq')?.fallback).toBe('str or dex');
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
