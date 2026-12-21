import { describe, it, expect, beforeAll } from 'vitest';
import { makeTempContentRoot, buildCharacter } from '../../test-support/fixtures';
import { loadPacks } from '../../test-support/real-content';
import { inventoryRow } from '#lib/character/schema.ts';
import { deriveSheet } from '#lib/character/derive.ts';
import type { ContentGraph } from '#lib/content/loader.ts';
import { activateOption } from './option-activation';
import type { PlayContext } from './outcome';

const S = 'Test';

// ITEM-ACTS: what a player does WITH an item is an option row its item grants, offered per entry
describe('an item’s acts', () => {
	let graph: ContentGraph;
	beforeAll(async () => {
		graph = await makeTempContentRoot({
			'items_srd.csv': [
				'id,systems,source,name_en,effects,category',
				`tonic,5.5e,${S},Tonic,,gear`,
				`rod,5.5e,${S},Rod,grant_resource:rod:3:consumable,wand`,
			],
			'resource_options_srd.csv': [
				'id,systems,source,name_en,resource_id,cost,action,action_type,granted_by',
				`drink_tonic,5.5e,${S},Drink,item,1,note:drunk,action,item:tonic`,
				`zap,5.5e,${S},Zap,rod,1,note:zapped,action,item:rod`,
			],
		});
	});
	const ctx = (): PlayContext => ({
		derive: (character) => deriveSheet(character, graph),
		locale: 'en',
		graph,
	});
	const carrying = (...rows: Parameters<typeof inventoryRow>[0][]) =>
		buildCharacter({ build: { ...buildCharacter().build, inventory: rows.map(inventoryRow) } });

	it('a stack-paid act is offered once per stack, and using it spends that stack', () => {
		const c = carrying(
			{ item: `item:${S}:tonic`, qty: 2, equipped: false, attuned: false },
			{ item: `item:${S}:tonic`, qty: 1, equipped: false, attuned: false },
		);
		const offered = deriveSheet(c, graph).resourceOptions.filter((o) => o.id === 'drink_tonic');
		expect(offered.map((o) => o.stack)).toEqual(c.build.inventory.map((e) => e.iid));
		expect(offered[0]).toMatchObject({ resourceId: '', resourceName: 'Tonic', cost: 1 });
		const [first, second] = offered;
		if (!first || !second) throw new Error('two acts');
		const once = activateOption(c, { option: first, effectRounds: 0 }, ctx()).character;
		expect(once.build.inventory.map((e) => e.qty)).toEqual([1, 1]);
		const last = activateOption(once, { option: second, effectRounds: 0 }, ctx()).character;
		expect(last.build.inventory.map((e) => e.qty)).toEqual([1]);
	});

	it('a charge-paid act is offered per copy carried, and spends that copy’s pool', () => {
		const c = carrying(
			{ item: `item:${S}:rod`, qty: 1, equipped: true, attuned: false },
			{ item: `item:${S}:rod`, qty: 1, equipped: true, attuned: false },
		);
		const zaps = deriveSheet(c, graph).resourceOptions.filter((o) => o.id === 'zap');
		expect(zaps.map((o) => o.resourceId)).toEqual(c.build.inventory.map((e) => `rod@${e.iid}`));
		const [first] = zaps;
		if (!first) throw new Error('an act');
		const used = activateOption(c, { option: first, effectRounds: 0 }, ctx()).character;
		expect(used.play.resourcesSpent).toEqual({ [first.resourceId]: 1 });
	});

	it('an item not carried offers nothing', () => {
		const ids = deriveSheet(buildCharacter(), graph).resourceOptions.map((o) => o.id);
		expect(ids).not.toContain('drink_tonic');
		expect(ids).not.toContain('zap');
	});
});

// the shipped potions of healing: each variety drinks for the dice its own table prints
describe.each([
	['srd-2014', 'SRD 5.1', '5e', 'action'],
	['srd-2024', 'SRD 5.2.1', '5.5e', 'bonus_action'],
] as const)('%s: a potion of healing', (dir, source, system, actionType) => {
	it.each([
		['potion_of_healing', '2d4+2'],
		['potion_of_greater_healing', '4d4+4'],
		['potion_of_superior_healing', '8d4+8'],
		['potion_of_supreme_healing', '10d4+20'],
	])('%s heals %s when drunk, out of its own stack', async (variety, dice) => {
		const graph = await loadPacks(dir);
		const c = buildCharacter({
			system,
			build: {
				...buildCharacter({ system }).build,
				inventory: [
					inventoryRow({
						item: `item:${source}:potions_of_healing`,
						qty: 2,
						equipped: false,
						attuned: false,
						choice: variety,
					}),
				],
			},
		});
		const drink = deriveSheet(c, graph).resourceOptions.find((o) => o.id === `drink_${variety}`);
		expect(drink).toMatchObject({ action: `heal:${dice}`, actionType, cost: 1 });
		expect(drink?.stack).toBe(c.build.inventory[0]?.iid);
	});
});
