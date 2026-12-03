import { describe, it, expect } from 'vitest';
import { makeRow } from './test-utils';
import { isRowActive, detectCollisions, isOwnFork } from './sources.svelte';
import type { ContentGraph, LoadedRow } from './loader';

const cfg = (over: Partial<Parameters<typeof isRowActive>[1]> = {}) => ({
	disabledFiles: [],
	disabledSources: [],
	collisions: {},
	...over,
});

// makeRow gives root:'test', file:'<type>.csv'
const row = (id: string, source: string, systems: string[]) => {
	const r = makeRow('effect', { id, name_en: id }, source);
	return { ...r, systems };
};

describe('two-dimensional source filtering', () => {
	it('hides a row whose FILE is disabled', () => {
		const r = row('blinded', 'SRD 5.1', ['5e']);
		expect(isRowActive(r, cfg())).toBe(true);
		expect(isRowActive(r, cfg({ disabledFiles: ['test/effect.csv'] }))).toBe(false);
	});

	it('hides a row whose SOURCE tag is disabled', () => {
		const r = row('blinded', 'SRD 5.1', ['5e']);
		expect(isRowActive(r, cfg({ disabledSources: ['SRD 5.1'] }))).toBe(false);
		expect(isRowActive(r, cfg({ disabledSources: ['SRD 5.2.1'] }))).toBe(true);
	});

	it('keep-one collision hides the losing sources, keeps the chosen one', () => {
		const srd = row('fireball', 'SRD 5.1', ['5e']);
		const hb = row('fireball', 'Homebrew', ['5e']);
		const keepHb = cfg({ collisions: { 'effect:fireball@5e': 'Homebrew' } });
		expect(isRowActive(hb, keepHb)).toBe(true);
		expect(isRowActive(srd, keepHb)).toBe(false);
		// 'all' (default / explicit) keeps both
		expect(isRowActive(srd, cfg())).toBe(true);
		expect(isRowActive(srd, cfg({ collisions: { 'effect:fireball@5e': 'all' } }))).toBe(true);
	});

	it("a fork's resolution reaches only its own edition: the 5.5e row stays (audit-ui C2)", () => {
		const srd = row('fireball', 'SRD 5.1', ['5e']);
		const newer = row('fireball', 'SRD 5.2.1', ['5.5e']);
		const hb = row('fireball', 'Homebrew', ['5e']);
		const keepHb = cfg({ collisions: { 'effect:fireball@5e': 'Homebrew' } });
		expect([hb, srd, newer].map((r) => isRowActive(r, keepHb))).toEqual([true, false, true]);
		// an older config's edition-less key still answers until the collision is resolved again
		const legacy = cfg({ collisions: { 'effect:fireball': 'Homebrew' } });
		expect(isRowActive(srd, legacy)).toBe(false);
	});
});

describe('collision detection', () => {
	const graphWith = (rows: LoadedRow[]): ContentGraph => {
		const articles = new Map<string, LoadedRow[]>();
		for (const r of rows) {
			const k = `${r.type}:${r.id}`;
			articles.set(k, [...(articles.get(k) ?? []), r]);
		}
		return { articles } as ContentGraph;
	};

	it('flags a same-id pair that OVERLAPS an edition (real ambiguity)', () => {
		const g = graphWith([row('fireball', 'SRD 5.1', ['5e']), row('fireball', 'Homebrew', ['5e'])]);
		const cols = detectCollisions(g);
		expect(cols).toHaveLength(1);
		expect(cols[0]?.sources.sort()).toEqual(['Homebrew', 'SRD 5.1']);
	});

	it('does NOT flag the disjoint 5e/5.5e SRD pair (coexist via the edition toggle)', () => {
		const g = graphWith([
			row('fireball', 'SRD 5.1', ['5e']),
			row('fireball', 'SRD 5.2.1', ['5.5e']),
		]);
		expect(detectCollisions(g)).toHaveLength(0);
	});

	it("groups a fork with its own edition only, and counts the user's own fork as no problem", () => {
		const g = graphWith([
			row('fireball', 'SRD 5.1', ['5e']),
			row('fireball', 'SRD 5.2.1', ['5.5e']),
			row('fireball', 'Homebrew', ['5e']),
		]);
		const cols = detectCollisions(g);
		expect(cols.map((c) => [c.key, c.sources.sort()])).toEqual([
			['effect:fireball@5e', ['Homebrew', 'SRD 5.1']],
		]);
		expect(cols.filter((c) => !isOwnFork(c))).toHaveLength(0);
	});

	it('ignores a single-source id', () => {
		expect(detectCollisions(graphWith([row('fireball', 'SRD 5.1', ['5e'])]))).toHaveLength(0);
	});
});
