/*
 * A tag that stands alone in a row (`holy_symbol`, `finesse`) is shown to the player as a word: on an
 * item's article, and beside each answer when a kit asks "which holy symbol". With no catalog label
 * the raw slug is what they read. The corpus is the shipped content, so a tag the content gains later
 * is covered the day it ships.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import Papa from 'papaparse';
import { parseItemTags } from './item-tags';
import { contentPacks, packDir } from '../../../tools/content-repo.mjs';
import { hasContentRepo } from '../../test-support/real-content';
import en from '../i18n/locales/en.json';
import uk from '../i18n/locales/uk.json';

function shippedFlagTags(): string[] {
	const out = new Set<string>();
	for (const pack of contentPacks())
		for (const file of readdirSync(packDir(pack)).filter((f) => f.endsWith('.csv'))) {
			const body = readFileSync(`${packDir(pack)}/${file}`, 'utf8')
				.replace(/^\uFEFF/, '') // a BOM (Excel safety) comes before the #-filter
				.split('\n')
				.filter((line) => !line.startsWith('#'))
				.join('\n');
			for (const row of Papa.parse<Record<string, string>>(body, {
				header: true,
				skipEmptyLines: true,
			}).data)
				for (const [name, value] of parseItemTags(row.tags)) if (value === '') out.add(name);
		}
	return [...out].sort();
}

describe.runIf(hasContentRepo)('item tag labels', () => {
	const flags = shippedFlagTags();

	it('finds the flag tags', () => {
		expect(flags).toContain('holy_symbol');
	});

	it.each([
		['en', en.itemTag],
		['uk', uk.itemTag],
	] as const)('every flag tag the content uses has a %s label', (_locale, labels) => {
		expect(flags.filter((name) => !(name in labels))).toEqual([]);
	});
});
