import { describe, it, expect } from 'vitest';
import { loadPacks } from '../../test-support/real-content';
import { linksOf, linkedLevel, linkedPrefill, linkedRowsOf } from './linked-tables';
import type { ContentGraph, LoadedRow } from './loader';

/*
 * HOMEBREW-LINKED: the join rules an article's linked list and its Add button run on. Read against
 * the REAL packs, because the failure worth catching is a column renamed in the schema and left
 * behind here — which a fixture would happily agree with.
 */
const rowOf = (
	graph: ContentGraph,
	type: 'class' | 'subclass' | 'species' | 'resource',
	id: string,
): LoadedRow => {
	const row = graph.list(type).find((r) => r.id === id);
	if (!row) throw new Error(`fixture row missing: ${type}:${id}`);
	return row;
};

/** The article's first table — the one every non-item type owns alone. */
const rowsOf = (graph: ContentGraph, parent: LoadedRow): LoadedRow[] => {
	const [link] = linksOf(parent);
	return link ? linkedRowsOf(graph, parent, link) : [];
};
const prefillOf = (parent: LoadedRow): Record<string, string> => {
	const [link] = linksOf(parent);
	return link ? linkedPrefill(parent, link) : {};
};

describe('linked tables · which rows an article owns', () => {
	it("a class lists only its OWN features — a subclass's rows belong to the subclass", async () => {
		const g = await loadPacks('srd-2024');
		const cleric = rowsOf(g, rowOf(g, 'class', 'cleric')).map((r) => r.id);
		const lifeDomain = rowsOf(g, rowOf(g, 'subclass', 'life_domain')).map((r) => r.id);
		expect(cleric).toContain('cleric_channel_divinity');
		expect(cleric.some((id) => lifeDomain.includes(id))).toBe(false);
		expect(lifeDomain).toContain('life_domain_preserve_life');
		// and they read in level order, which is the only order a feature list is useful in
		const levels = rowsOf(g, rowOf(g, 'class', 'cleric')).map(linkedLevel);
		expect(levels).toEqual([...levels].sort((a, b) => a - b));
	});

	it('a species owns its lineages and a resource owns its spend options', async () => {
		const g2014 = await loadPacks('srd-2014');
		expect(rowsOf(g2014, rowOf(g2014, 'species', 'elf')).map((r) => r.id)).toContain('high_elf');
		const g = await loadPacks('srd-2024');
		expect(rowsOf(g, rowOf(g, 'resource', 'rage')).length).toBeGreaterThan(0);
	});

	it('a type with no linked table has none, so its article shows no section', async () => {
		const g = await loadPacks('srd-2024');
		const fireball = g.list('spell').find((r) => r.id === 'fireball');
		expect(linksOf(fireball!)).toEqual([]);
	});

	it('the prefill carries every join a person cannot guess, plus the required level', async () => {
		const g = await loadPacks('srd-2024');
		expect(prefillOf(rowOf(g, 'subclass', 'life_domain'))).toEqual({
			class_id: 'cleric', // carried from the subclass — a feature needs BOTH ids
			subclass_id: 'life_domain',
			systems: '5.5e',
			level: '1',
		});
		expect(prefillOf(rowOf(g, 'species', 'elf'))).toEqual({
			species_id: 'elf',
			systems: '5.5e',
		});
	});

	it('an item lists its varieties and its acts, and a variety of an item its own acts', async () => {
		const g = await loadPacks('srd-2024');
		const potions = g.list('item').find((r) => r.id === 'potions_of_healing');
		if (!potions) throw new Error('fixture row missing: potions_of_healing');
		const [varieties, acts] = linksOf(potions);
		expect(varieties?.child).toBe('option');
		expect(acts?.child).toBe('resource_option');
		const common = rowsOf(g, potions).find((r) => r.id === 'potion_of_healing');
		if (!common || !acts) throw new Error('fixture row missing: the common variety');
		expect(linksOf(common).map((l) => l.child)).toEqual(['resource_option']);
		expect(linkedRowsOf(g, common, acts).length).toBeGreaterThan(0);
		expect(linkedPrefill(common, acts)).toMatchObject({
			granted_by: 'option:potion_of_healing',
			resource_id: 'item',
		});
		// a class feature's option is no item's: it owns no acts
		const pact = g
			.list('option')
			.find((r) => String(r.data.option_of).startsWith('class_feature:'));
		if (!pact) throw new Error('fixture row missing: a feature option');
		expect(linksOf(pact)).toEqual([]);
	});
});
