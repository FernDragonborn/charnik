import { describe, expect, it } from 'vitest';
import { loadPacks } from '../../test-support/real-content';
import type { ContentGraph } from '../content/loader';
import { originLanguages } from './features';

/** The shipped origins, read as the builder reads them (a character must not speak nothing). */
function spoken(
	graph: ContentGraph,
	system: string,
	ids: Partial<Record<'species' | 'option' | 'background', string>>,
) {
	const of = <Row extends { id: string }>(rows: readonly Row[], id?: string) =>
		id ? rows.find((r) => r.id === id) : undefined;
	const found = originLanguages(graph, system, {
		species: of(graph.list('species', { system }), ids.species),
		speciesOption: of(graph.list('species_option', { system }), ids.option),
		background: of(graph.list('background', { system }), ids.background),
	});
	return { ids: found.granted.map((g) => g.row.id), choices: found.choices };
}

describe('originLanguages', () => {
	it('5e: the species names its languages, a lineage and a background add choices', async () => {
		const g = await loadPacks('srd-2014');
		expect(spoken(g, '5e', { species: 'dwarf' })).toEqual({
			ids: ['common', 'dwarvish'],
			choices: 0,
		});
		expect(spoken(g, '5e', { species: 'elf', option: 'high_elf' })).toEqual({
			ids: ['common', 'elvish'],
			choices: 1,
		});
		expect(spoken(g, '5e', { species: 'human', background: 'acolyte' })).toEqual({
			ids: ['common'],
			choices: 3,
		});
	});

	it('5.5e: every character speaks Common and chooses two more', async () => {
		const g = await loadPacks('srd-2024');
		expect(spoken(g, '5.5e', { species: 'orc', background: 'soldier' })).toEqual({
			ids: ['common'],
			choices: 2,
		});
	});

	it('says which source owes each choice', async () => {
		const g = await loadPacks('srd-2014');
		const found = originLanguages(g, '5e', {
			species: g.list('species', { system: '5e' }).find((r) => r.id === 'human'),
			speciesOption: undefined,
			background: g.list('background', { system: '5e' }).find((r) => r.id === 'acolyte'),
		});
		expect(found.choicesFrom.map((c) => [c.from?.id, c.count])).toEqual([
			['human', 1],
			['acolyte', 2],
		]);
	});
});
