import { describe, it, expect, beforeAll } from 'vitest';
import { loadPacks } from '../../test-support/real-content';
import { newCharacter, classRow } from './schema';
import { ownedRowRefs } from './owned-rows';
import type { ContentGraph } from '../content/loader';

const S = 'SRD 5.2.1';
let graph: ContentGraph;
beforeAll(async () => {
	graph = await loadPacks('srd-2024');
});

describe('ownedRowRefs — what the character search looks through', () => {
	it('holds the spells first, then the features, each once', () => {
		const c = newCharacter('valen', 'Valen', '5.5e');
		c.build.classes = [classRow({ class: `class:${S}:warlock`, level: 3 })];
		c.build.spells = [{ spell: `spell:${S}:hex`, prepared: true, alwaysPrepared: false }];
		const refs = ownedRowRefs(c, graph);
		expect(refs[0]).toBe(`spell:${S}:hex`);
		expect(new Set(refs).size).toBe(refs.length);
		expect(refs.some((ref) => ref.startsWith('class_feature:'))).toBe(true);
	});
});
