/*
 * One thing, one name (docs/guide/glossary.md). The document a translator reads IS the rule this
 * checks: its table is parsed here, so the two cannot disagree.
 */
import { describe, it, expect } from 'vitest';
import glossary from '../../../docs/guide/glossary.md?raw';
import uk from './locales/uk.json';

type Catalog = { [key: string]: string | Catalog };

const strings = (node: Catalog, prefix = ''): [string, string][] =>
	Object.entries(node).flatMap(([key, value]): [string, string][] =>
		typeof value === 'string' ? [[prefix + key, value]] : strings(value, `${prefix}${key}.`),
	);

/** The last column of every row of the table: the names a thing does not go by. */
const refusedNames = glossary
	.split('\n')
	.filter((line) => line.startsWith('| ') && !line.startsWith('| ---'))
	.slice(1)
	.flatMap((line) => line.split('|').at(-2)?.split(',') ?? [])
	.map((name) => name.trim())
	.filter(Boolean);

/** A whole word, in any case; `…` leaves its ending open. An abbreviation keeps its case: `КО` is
 *  Armor Class, and "ко" may be anything. */
function asPattern(name: string): RegExp {
	const open = name.endsWith('…');
	const word = open ? name.slice(0, -1) : name;
	const isAbbreviation = word === word.toUpperCase();
	return new RegExp(`(?<!\\p{L})${word}${open ? '' : '(?!\\p{L})'}`, isAbbreviation ? 'u' : 'iu');
}

describe('the glossary', () => {
	it('is read: the table yields names to refuse', () => {
		expect(refusedNames).toContain('КО');
		expect(refusedNames).toContain('бекграунд…');
	});

	it('matches a word and not a part of one', () => {
		expect('бонус до КО').toMatch(asPattern('КО'));
		expect('КОЛО').not.toMatch(asPattern('КО'));
		expect('Бекграунду').toMatch(asPattern('бекграунд…'));
	});

	it('no Ukrainian string calls a thing by a second name', () => {
		const found = strings(uk).flatMap(([key, text]) =>
			refusedNames
				.filter((name) => asPattern(name).test(text))
				.map((name) => `${key}: «${name}» in «${text}»`),
		);
		expect(found).toEqual([]);
	});
});
