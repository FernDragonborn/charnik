import { describe, it, expect, beforeAll } from 'vitest';
import { MemoryStorage } from '../storage/memory';
import { loadContent, type ContentGraph } from './loader';
import {
	foldedNames,
	makeNameIndex,
	makeTextIndex,
	mostlyUnnamedIn,
	plainText,
	searchContent,
} from './search';

const HEAD =
	'id,systems,source,name_en,name_uk,text_en,level,school,casting_time,range,components,duration,concentration,ritual';
const row = (
	id: string,
	name_en: string,
	name_uk: string,
	text_en: string,
	systems: string,
	source: string,
) =>
	`${id},${systems},${source},${name_en},${name_uk},"${text_en}",3,evocation,Action,60 feet,V,Instantaneous,false,false`;

async function seed(): Promise<ContentGraph> {
	const s = new MemoryStorage();
	await s.write(
		'a/spells_srd.csv',
		[
			HEAD,
			row(
				'fireball',
				'Fireball',
				'Вогняна куля',
				'A streak blossoms into an explosion of flame.',
				'5.5e',
				'SRD 5.2.1',
			),
			row(
				'shield',
				'Shield',
				'',
				'An invisible barrier of magic force appears.',
				'5.5e',
				'SRD 5.2.1',
			),
			row(
				'hideous_laughter',
				'Tasha’s Hideous Laughter',
				'Жахливий сміх Ташʼї',
				'A creature you choose that you can see perceives everything as hilariously funny.',
				'5.5e',
				'SRD 5.2.1',
			),
			row(
				'healing-word',
				'Healing Word',
				'',
				'A creature regains hit points equal to 2d4.',
				'5.5e',
				'SRD 5.2.1',
			),
		].join('\n'),
	);
	await s.write(
		'b/spells_srd.csv',
		[HEAD, row('fireball', 'Fireball', '', 'An explosion of flame.', '5e', 'SRD 5.1')].join('\n'),
	);
	return loadContent(s, ['a', 'b']);
}

const both = { editions: ['5e', '5.5e'], locale: 'en' };

describe('content search', () => {
	let graph: ContentGraph;
	let name: ReturnType<typeof makeNameIndex>;
	let text: ReturnType<typeof makeTextIndex>;
	beforeAll(async () => {
		graph = await seed();
		name = makeNameIndex(graph);
		text = makeTextIndex(graph, 'en');
	});

	it('plainText strips HTML + markdown markers', () => {
		expect(plainText('<b>Cone</b> _of_ *Cold* #head')).toBe('Cone of Cold head');
	});

	it('finds by name across editions and filters by edition', () => {
		expect(searchContent(name, text, 'fireball', both).length).toBe(2);
		const only = searchContent(name, text, 'fireball', { editions: ['5.5e'], locale: 'en' });
		expect(only.length).toBe(1);
		expect(only[0]!.systems).toContain('5.5e');
	});

	it('tolerates a typo in the name', () => {
		const r = searchContent(name, text, 'firball', both);
		expect(r.some((x) => x.id === 'fireball')).toBe(true);
	});

	it('matches article text and returns a snippet (name-only match has none)', () => {
		const byText = searchContent(name, text, 'barrier', both); // only in Shield's text
		expect(byText[0]?.id).toBe('shield');
		expect(byText[0]!.snippet).toMatch(/barrier/i);
		const byName = searchContent(name, text, 'shield', both);
		expect(byName[0]!.snippet).toBe(''); // matched by name → no snippet
	});

	it('is cross-language on names (Ukrainian query hits name_uk)', () => {
		const r = searchContent(name, text, 'куля', both);
		expect(r.some((x) => x.id === 'fireball')).toBe(true);
	});

	it('reads every apostrophe-like mark as one, in a name of any language', () => {
		for (const query of ["tasha's hideous laughter", "жахливий сміх таш'ї"])
			expect(name.search(query)[0]?.score).toBeLessThan(0.01);
	});

	it('puts the entry called exactly that above every name that only contains the word', async () => {
		const storage = new MemoryStorage();
		const longer = ['Animated Shield', 'Arrow Shield', 'Shield Master', 'Spellguard Shield'];
		await storage.write(
			'a/spells_x.csv',
			[
				HEAD,
				...longer.map((n, i) => row(`s${i}`, n, '', 'x', '5e', 'SRD 5.1')),
				row('shield', 'Shield', 'Щит', 'x', '5e', 'SRD 5.1'),
			].join('\n'),
		);
		const many = await loadContent(storage, ['a']);
		const find = (query: string) =>
			searchContent(makeNameIndex(many), makeTextIndex(many, 'en'), query, { ...both, limit: 2 });
		expect(find('shield').map((r) => [r.name, r.exact])).toEqual([
			['Shield', true],
			['Shield Master', false],
		]);
		expect(find('щит')[0]).toMatchObject({ name: 'Shield', exact: true });
	});

	it('folds the names of every language, and says when a language names few of the entries', () => {
		const names = [...foldedNames(graph).values()].flat();
		expect(names).toContain('fireball');
		expect(names.some((n) => n.includes('куля'))).toBe(true);
		expect(mostlyUnnamedIn(graph.rows, 'en')).toBe(false);
		expect(mostlyUnnamedIn(graph.rows, 'de')).toBe(true);
	});

	it('ignores queries shorter than 2 chars', () => {
		expect(searchContent(name, text, 'f', both)).toEqual([]);
	});
});
