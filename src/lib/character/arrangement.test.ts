import { describe, expect, it } from 'vitest';
import { newCharacter } from './schema.ts';
import { ARRANGEMENT_SCREEN, arrangementOf, editableArrangementOf } from './arrangement.ts';

describe('arrangement · the phone keeps its own, seeded from the desktop', () => {
	it('reads the desktop until the phone is first arranged, then copies it once', () => {
		const { ui } = newCharacter('a', 'A', '5e');
		ui.spellsPinned = ['spell:srd:shield'];
		ui.rowOrder = { attacks: ['b', 'a'] };
		expect(arrangementOf(ui, ARRANGEMENT_SCREEN.phone).spellsPinned).toEqual(['spell:srd:shield']);
		expect(ui.phoneArrangement).toBeUndefined();

		const phone = editableArrangementOf(ui, ARRANGEMENT_SCREEN.phone);
		phone.spellsPinned = [];
		phone.rowOrder.attacks?.reverse();

		expect(arrangementOf(ui, ARRANGEMENT_SCREEN.desktop).spellsPinned).toEqual([
			'spell:srd:shield',
		]);
		expect(ui.rowOrder.attacks).toEqual(['b', 'a']);
		expect(arrangementOf(ui, ARRANGEMENT_SCREEN.phone).rowOrder.attacks).toEqual(['a', 'b']);

		// a later desktop change no longer reaches the phone
		ui.featuresPinned = ['feature:srd:rage'];
		expect(arrangementOf(ui, ARRANGEMENT_SCREEN.phone).featuresPinned).toEqual([]);
	});

	it('the desktop edits the shared arrangement itself', () => {
		const { ui } = newCharacter('b', 'B', '5e');
		expect(editableArrangementOf(ui, ARRANGEMENT_SCREEN.desktop)).toBe(ui);
		expect(ui.phoneArrangement).toBeUndefined();
	});
});
