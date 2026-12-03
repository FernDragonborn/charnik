import { describe, expect, it } from 'vitest';
import type { LoadedRow } from './loader';
import { makeRow } from './test-utils';
import { differingColumns, foldEditions } from './edition-pairs';

const row = (source: string, systems: string[], data: Record<string, unknown>): LoadedRow => ({
	...makeRow('spell', { id: 'fireball', systems, ...data }, source),
	systems,
});

const old = row('SRD 5.1', ['5e'], {
	range: '150 feet',
	text_en: 'A bright streak',
	text_uk: 'Яскрава',
});
const now = row('SRD 5.2.1', ['5.5e'], { range: '150 feet', text_en: 'A bright streak flashes' });
const mine = row('Homebrew', ['5.5e'], { range: '300 feet' });

describe('edition pairs', () => {
	it('folds an article to its newest edition, or to the one the reader switched to', () => {
		expect(foldEditions([old, now, mine], null)).toEqual([now, mine]);
		expect(foldEditions([old, now, mine], old)).toEqual([old, mine]);
		expect(foldEditions([old], now)).toEqual([old]);
	});

	it('names the columns that differ, prose in English alone', () => {
		expect(differingColumns(old, now)).toEqual(['text']);
		expect(differingColumns(now, now)).toEqual([]);
	});
});
