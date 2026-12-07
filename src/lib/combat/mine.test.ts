import { describe, expect, it } from 'vitest';
import type { Arrangement } from '#lib/character/arrangement.ts';
import {
	isPinned,
	MINE_KIND,
	MINE_ORDER,
	MINE_ROW_ORDER,
	mineEntries,
	mineKey,
	mineOrderOf,
	mineRuns,
	MINE_STARTER,
	mineStarterOf,
	pinAll,
	starterEntries,
	togglePinned,
} from './mine.ts';

const empty = (): Arrangement => ({
	rowOrder: {},
	spellsPinned: [],
	featuresPinned: [],
	rowsPinned: [],
});

describe('Mine', () => {
	it('keeps a spell and a feature in their own lists, everything else as kind|id', () => {
		const a = empty();
		togglePinned(a, { kind: MINE_KIND.spell, id: 'spell:SRD:hex' });
		togglePinned(a, { kind: MINE_KIND.feature, id: 'classfeature:SRD:rage' });
		togglePinned(a, { kind: MINE_KIND.item, id: 'iid-1' });
		expect(a.spellsPinned).toEqual(['spell:SRD:hex']);
		expect(a.featuresPinned).toEqual(['classfeature:SRD:rage']);
		expect(a.rowsPinned).toEqual(['item|iid-1']);
		expect(isPinned(a, { kind: MINE_KIND.item, id: 'iid-1' })).toBe(true);
		togglePinned(a, { kind: MINE_KIND.item, id: 'iid-1' });
		expect(a.rowsPinned).toEqual([]);
	});

	it('groups by kind in the fixed order, or follows the player across kinds', () => {
		const a = empty();
		togglePinned(a, { kind: MINE_KIND.skill, id: 'athletics' });
		togglePinned(a, { kind: MINE_KIND.attack, id: 'greataxe' });
		togglePinned(a, { kind: MINE_KIND.spell, id: 'spell:SRD:hex' });
		togglePinned(a, { kind: MINE_KIND.attack, id: 'handaxe' });
		const grouped = mineEntries(a, MINE_ORDER.kind).map(mineKey);
		expect(grouped).toEqual([
			'attack|greataxe',
			'attack|handaxe',
			'spell|spell:SRD:hex',
			'skill|athletics',
		]);
		a.rowOrder[MINE_ROW_ORDER] = ['skill|athletics', 'attack|handaxe', 'spell|spell:SRD:hex'];
		const free = mineEntries(a, MINE_ORDER.free);
		// a row the saved order does not name yet goes to the end
		expect(free.map(mineKey)).toEqual([
			'skill|athletics',
			'attack|handaxe',
			'spell|spell:SRD:hex',
			'attack|greataxe',
		]);
		expect(mineRuns(free).map((run) => `${run.kind}:${run.ids.length}`)).toEqual([
			'skill:1',
			'attack:1',
			'spell:1',
			'attack:1',
		]);
		expect(mineRuns(mineEntries(a, MINE_ORDER.kind))[0]).toEqual({
			kind: MINE_KIND.attack,
			ids: ['greataxe', 'handaxe'],
		});
	});

	it('reads an order it does not know as grouped, and skips a pin of a kind it does not know', () => {
		expect(mineOrderOf('by-colour')).toBe(MINE_ORDER.kind);
		const a = empty();
		a.rowsPinned = ['mount|horse', 'resource|rage'];
		expect(mineEntries(a, MINE_ORDER.kind).map(mineKey)).toEqual(['resource|rage']);
	});

	it('offers attacks, each prepared spell once and resources, and pins only what is not pinned', () => {
		const starter = starterEntries({
			attackIds: ['greataxe'],
			spells: [
				{ ref: 'spell:SRD:hex', prepState: 'on' },
				{ ref: 'spell:SRD:hex', prepState: 'on' },
				{ ref: 'spell:SRD:light', prepState: 'always' },
				{ ref: 'spell:SRD:fly', prepState: '' },
			],
			resourceIds: ['rage'],
		});
		expect(starter.map(mineKey)).toEqual([
			'attack|greataxe',
			'spell|spell:SRD:hex',
			'spell|spell:SRD:light',
			'resource|rage',
		]);
		const a = empty();
		togglePinned(a, { kind: MINE_KIND.resource, id: 'rage' });
		pinAll(a, starter);
		expect(a.spellsPinned).toEqual(['spell:SRD:hex', 'spell:SRD:light']);
		expect(a.rowsPinned).toEqual(['resource|rage', 'attack|greataxe']);
	});

	it('reads an unknown starter state as settled, so nothing is offered twice', () => {
		expect(mineStarterOf('offer')).toBe(MINE_STARTER.offer);
		expect(mineStarterOf('later')).toBe(MINE_STARTER.settled);
	});
});
