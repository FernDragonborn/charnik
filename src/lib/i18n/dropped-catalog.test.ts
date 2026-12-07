import { describe, expect, it } from 'vitest';
import { CATALOG_PROBLEM, localeIdOf, readCatalog } from './dropped-catalog';

describe('a dropped-in catalog', () => {
	it('takes its id from the file name, and refuses one that is not a language tag', () => {
		expect(localeIdOf('de.json')).toBe('de');
		expect(localeIdOf('pt-BR.json')).toBe('pt-BR');
		expect(localeIdOf('../evil.json')).toBeNull();
		expect(readCatalog('My Language.json', '{}')).toBe(CATALOG_PROBLEM.badName);
	});

	it('does not replace a built-in language', () => {
		expect(readCatalog('uk.json', '{"a":"b"}')).toBe(CATALOG_PROBLEM.builtIn);
	});

	it('names itself, and says right-to-left by its id', () => {
		const catalog = readCatalog('ar.json', '{"locale":{"name":"العربية"},"roster":{"edit":"x"}}');
		expect(typeof catalog === 'string' ? catalog : catalog.meta).toEqual({
			id: 'ar',
			label: 'العربية',
			dir: 'rtl',
		});
	});

	it('drops the messages that do not parse, and counts them', () => {
		const catalog = readCatalog(
			'de.json',
			JSON.stringify({ roster: { edit: '{name} bearbeiten', level: 'Stufe {level', count: 7 } }),
		);
		if (typeof catalog === 'string') throw new Error(catalog);
		expect(catalog.messages).toEqual({ roster: { edit: '{name} bearbeiten' } });
		expect(catalog.dropped).toBe(1);
		expect(catalog.meta.label).toBe('de');
	});

	it('is refused when it is not JSON or holds no message', () => {
		expect(readCatalog('de.json', 'not json')).toBe(CATALOG_PROBLEM.notJson);
		expect(readCatalog('de.json', '{"a":{"b":1}}')).toBe(CATALOG_PROBLEM.empty);
	});
});
