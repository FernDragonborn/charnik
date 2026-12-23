import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '#lib/i18n/locales/en.json';
import uk from '#lib/i18n/locales/uk.json';
import { searchSettings, sectionOfPlace, SETTING_ENTRIES } from './settings-search';

const wordsOf =
	(catalog: unknown) =>
	(key: string): string => {
		const found = key
			.split('.')
			.reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], catalog);
		if (typeof found !== 'string') throw new Error(`${key} is not in the catalog`);
		return found;
	};
const found = (query: string, catalog: unknown) =>
	searchSettings(query, SETTING_ENTRIES, wordsOf(catalog)).map((entry) => entry.nameKey);

describe('the search in Settings', () => {
	it.each([
		['en', en],
		['uk', uk],
	])('has every text it searches, and a section to lead to (%s)', (_id, catalog) => {
		for (const { nameKey, aboutKeys, place } of SETTING_ENTRIES) {
			for (const key of [nameKey, ...aboutKeys]) expect(wordsOf(catalog)(key)).not.toBe('');
			expect(sectionOfPlace(place)).toBeDefined();
		}
	});

	it('puts what is called so before what only mentions it, and finds nothing for nothing', () => {
		expect(found('тем', uk)[0]).toBe('settings.themes.title');
		expect(found('reduce', en)).toContain('settings.general.reduceMotion');
		expect(found('github', en)).toEqual(['settings.packs.title']);
		expect(found('  ', en)).toEqual([]);
	});

	it('leads to a row that is really there, and knows every row there is', () => {
		const folder = 'src/lib/components/settings';
		const files = readdirSync(folder)
			.filter((file) => file.endsWith('.svelte'))
			.map((file) => `${folder}/${file}`);
		const marked = [...files, 'src/routes/settings/+page.svelte']
			.flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/data-setting="([\w.]+)"/g)])
			.map((match) => match[1]);
		expect([...marked].sort()).toEqual(SETTING_ENTRIES.map((entry) => entry.nameKey).sort());
	});
});
