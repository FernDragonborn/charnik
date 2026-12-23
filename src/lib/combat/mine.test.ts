import { describe, expect, it } from 'vitest';
import type { Arrangement } from '#lib/character/arrangement.ts';
import { UNARMED_STRIKE_ID } from './attacks.ts';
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

	const weapon = (id: string) => ({
		id,
		damageParts: [{ pool: { 8: 1 }, mod: 3, type: 'slashing' }],
	});
	const fists = { id: UNARMED_STRIKE_ID, damageParts: [{ pool: {}, mod: 4, type: 'bludgeoning' }] };
	const spell = (
		ref: string,
		level: number,
		resolution: '' | 'hit' | 'save' = '',
		castTimeIcon: '' | 'react' | 'bonus' = '',
		prepState: '' | 'on' | 'always' = 'on',
	) => ({ id: ref, ref, level, resolution, castTimeIcon, prepState });
	const offered = (rows: Parameters<typeof starterEntries>[0]) => starterEntries(rows).map(mineKey);

	it('offers a turn’s worth, however many spells are prepared', () => {
		expect(
			offered({
				attacks: [fists, weapon('greataxe'), weapon('handaxe'), weapon('javelin')],
				spells: [
					spell('light', 0),
					spell('fire-bolt', 0, 'hit'),
					spell('eldritch-blast', 0, 'hit'),
					spell('detect-magic', 1),
					spell('burning-hands', 1, 'save'),
					spell('rebuke', 1, 'save', 'react'),
					spell('rebuke', 1, 'save', 'react'),
					spell('misty-step', 2, '', 'bonus'),
					spell('scorching-ray', 2, 'hit'),
					spell('fireball', 3, 'save'),
					spell('unprepared', 5, 'save', '', ''),
				],
				resourceIds: ['rage', 'focus', 'surge', 'wind'],
			}),
		).toEqual([
			'attack|greataxe',
			'attack|handaxe',
			'spell|fire-bolt',
			'spell|rebuke',
			'spell|fireball',
			'spell|scorching-ray',
			'spell|burning-hands',
			'resource|rage',
			'resource|focus',
			'resource|surge',
		]);
	});

	it('offers bare fists to who has no weapon, and to who fights with them', () => {
		const alone = { spells: [], resourceIds: [] };
		expect(offered({ attacks: [fists], ...alone })).toEqual([`attack|${UNARMED_STRIKE_ID}`]);
		const monk = { ...fists, damageParts: weapon('').damageParts };
		expect(offered({ attacks: [weapon('staff'), monk], ...alone })).toEqual([
			'attack|staff',
			`attack|${UNARMED_STRIKE_ID}`,
		]);
	});

	it('pins only what is not pinned', () => {
		const a = empty();
		togglePinned(a, { kind: MINE_KIND.resource, id: 'rage' });
		pinAll(a, [
			{ kind: MINE_KIND.attack, id: 'greataxe' },
			{ kind: MINE_KIND.spell, id: 'hex' },
			{ kind: MINE_KIND.resource, id: 'rage' },
		]);
		expect(a.spellsPinned).toEqual(['hex']);
		expect(a.rowsPinned).toEqual(['resource|rage', 'attack|greataxe']);
	});

	it('reads an unknown starter state as settled, so nothing is offered twice', () => {
		expect(mineStarterOf('offer')).toBe(MINE_STARTER.offer);
		expect(mineStarterOf('later')).toBe(MINE_STARTER.settled);
	});
});
