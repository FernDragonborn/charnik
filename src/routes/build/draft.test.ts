import { describe, expect, it } from 'vitest';
import { blankDraft, newClassRow } from './draft';
import { allSelectedRefs, remapRefs } from './draft-refs';

describe('remapRefs', () => {
	it('rewrites every ref the draft holds, so the edition switch misses no field', () => {
		const draft = blankDraft();
		draft.speciesId = 'species';
		draft.speciesOptionId = 'option';
		draft.backgroundId = 'background';
		draft.classes = [{ ...newClassRow(), classId: 'class', subclassId: 'subclass' }];
		draft.slotFeats = { slot: 'feat' };
		draft.selectedLanguages = ['language'];
		draft.inventory = [{ iid: 'i1', item: 'item', qty: 1, equipped: false, attuned: false }];
		draft.selectedSpells = ['spell'];
		remapRefs(draft, (_type, ref) => `${ref}!`);
		const refs = allSelectedRefs(draft);
		expect(refs).toHaveLength(9);
		expect(refs.every((r) => r.ref.endsWith('!'))).toBe(true);
	});
});
