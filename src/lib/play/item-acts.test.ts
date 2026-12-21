import { describe, it, expect, beforeAll } from 'vitest';
import { makeTempContentRoot, buildCharacter } from '../../test-support/fixtures';
import { loadPacks } from '../../test-support/real-content';
import { inventoryRow } from '#lib/character/schema.ts';
import { deriveSheet } from '#lib/character/derive.ts';
import { resolveItem } from '#lib/content/resolved-item.ts';
import type { ContentGraph } from '#lib/content/loader.ts';
import { activateOption } from './option-activation';
import type { PlayContext } from './outcome';
import { spendResource } from './resources';
import { rngSequence } from '../../test-support/rng';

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

	it('the common one is the Adventuring Gear potion too: its price and weight are the variety’s', async () => {
		const graph = await loadPacks(dir);
		const row = graph.get(`item:${source}:potions_of_healing`);
		if (row?.type !== 'item') throw new Error('the article');
		expect(graph.get(`item:${source}:potion_of_healing`)).toBeUndefined();
		const common = resolveItem(graph, row, undefined, 'potion_of_healing');
		expect(common.cost?.toLowerCase()).toBe('50 gp');
		expect(common.weightLb).toBe(1);
		expect(resolveItem(graph, row, undefined, 'potion_of_supreme_healing').cost).toBeUndefined();
	});
});

// ITEM-ACTS: an item's last charge rolls its chance into the log and OFFERS its outcome
describe('an item’s last charge', () => {
	let graph: ContentGraph;
	beforeAll(async () => {
		graph = await makeTempContentRoot({
			'items_srd.csv': [
				'id,systems,source,name_en,effects,category',
				`frail_rod,5.5e,${S},Frail Rod,grant_resource:frail_rod:1:dawn;on_event:last_charge:chance:1d20==1:destroyed,wand`,
				`old_staff,5.5e,${S},Old Staff,grant_resource:old_staff:1:dawn;on_event:last_charge:becomes:stick,staff`,
				`deep_staff,5.5e,${S},Deep Staff,grant_resource:deep_staff:2:dawn;on_event:last_charge:chance:1d20>=20:regain:1d4,staff`,
				`stick,5.5e,${S},Stick,,weapon`,
			],
		});
	});
	const ctx = (...draws: number[]): PlayContext => ({
		derive: (character) => deriveSheet(character, graph),
		locale: 'en',
		graph,
		...(draws.length ? { rng: rngSequence(...draws) } : {}),
	});
	const holding = (id: string) =>
		buildCharacter({
			build: {
				...buildCharacter().build,
				inventory: [
					inventoryRow({ item: `item:${S}:${id}`, qty: 1, equipped: true, attuned: false }),
				],
			},
		});
	const spendAll = (c: ReturnType<typeof holding>, id: string, ...draws: number[]) => {
		const pool = `${id}@${c.build.inventory[0]?.iid ?? ''}`;
		const max = deriveSheet(c, graph).resources.find((r) => r.id === pool)?.max ?? 0;
		return spendResource(c, { id: pool, count: max }, ctx(...draws));
	};

	it('a chance that comes up offers the outcome, and the offer removes the item', () => {
		const c = holding('frail_rod');
		const out = spendAll(c, 'frail_rod', 0); // a 1 on the d20
		expect(out.log[0]?.rolled?.total).toBe(1);
		const offer = out.notices.find((n) => n.offer)?.offer;
		expect(offer).toBeDefined();
		if (!offer) return;
		expect(offer.act(out.character, ctx()).character.build.inventory).toEqual([]);
	});

	it('a chance that does not come up is only a roll in the log', () => {
		const out = spendAll(holding('frail_rod'), 'frail_rod', 0.5);
		expect(out.log[0]?.rolled?.total).toBe(11);
		expect(out.notices.some((n) => n.offer)).toBe(false);
	});

	it('becomes offers the item it turns into, from the same pack', () => {
		const out = spendAll(holding('old_staff'), 'old_staff');
		const offer = out.notices.find((n) => n.offer)?.offer;
		if (!offer) throw new Error('an offer');
		const after = offer.act(out.character, ctx()).character;
		expect(after.build.inventory[0]?.item).toBe(`item:${S}:stick`);
	});

	it('regain rolls its charges back into the pool', () => {
		const c = holding('deep_staff');
		const out = spendAll(c, 'deep_staff', 0.99); // a 20
		const offer = out.notices.find((n) => n.offer)?.offer;
		if (!offer) throw new Error('an offer');
		const pool = `deep_staff@${c.build.inventory[0]?.iid ?? ''}`;
		const after = offer.act(out.character, ctx(0.5)).character; // a 3 on the d4
		expect(after.play.resourcesSpent[pool]).toBe(0);
	});

	it('a pool already empty does not fire again', () => {
		const out = spendAll(holding('old_staff'), 'old_staff');
		const pool = `old_staff@${out.character.build.inventory[0]?.iid ?? ''}`;
		const again = spendResource(out.character, { id: pool, count: 1 }, ctx());
		expect(again.notices.some((n) => n.offer)).toBe(false);
	});
});

describe.each([
	['srd-2014', 'SRD 5.1', '5e'],
	['srd-2024', 'SRD 5.2.1', '5.5e'],
] as const)('%s: a Wand of Fireballs at its last charge', (dir, source, system) => {
	it('crumbles on a 1 — offered, not done', async () => {
		const graph = await loadPacks(dir);
		const c = buildCharacter({
			system,
			build: {
				...buildCharacter({ system }).build,
				inventory: [
					inventoryRow({
						item: `item:${source}:wand_of_fireballs`,
						qty: 1,
						equipped: true,
						attuned: true,
					}),
				],
			},
		});
		const ctx: PlayContext = {
			derive: (character) => deriveSheet(character, graph),
			locale: 'en',
			graph,
			rng: rngSequence(0),
		};
		const pool = `wand_of_fireballs@${c.build.inventory[0]?.iid ?? ''}`;
		const out = spendResource(c, { id: pool, count: 7 }, ctx);
		expect(out.character.build.inventory).toHaveLength(1);
		expect(out.notices.find((n) => n.offer)?.text).toMatchObject({
			key: 'combat.lastCharge.destroyed',
		});
	});
});

// ITEM-ACTS: an item casts a spell it was paid for, at its own level and save DC
describe('an item that casts', () => {
	let graph: ContentGraph;
	beforeAll(async () => {
		graph = await makeTempContentRoot({
			'spells_srd.csv': [
				'id,systems,source,name_en,level,school,casting_time,range,components,duration,classes',
				`burst,5.5e,${S},Burst,3,evocation,1 action,150 feet,V,Instantaneous,wizard`,
			],
			'items_srd.csv': [
				'id,systems,source,name_en,effects,category',
				`burst_wand,5.5e,${S},Burst Wand,grant_resource:burst_wand:7:dawn,wand`,
			],
			'resource_options_srd.csv': [
				'id,systems,source,name_en,resource_id,cost,action,action_type,granted_by',
				`wand_burst,5.5e,${S},Burst,burst_wand,x<=3,cast:burst@2+x:dc15,action,item:burst_wand`,
			],
		});
	});
	const ctx = (): PlayContext => ({
		derive: (character) => deriveSheet(character, graph),
		locale: 'en',
		graph,
	});
	const c = () =>
		buildCharacter({
			build: {
				...buildCharacter().build,
				inventory: [
					inventoryRow({ item: `item:${S}:burst_wand`, qty: 1, equipped: true, attuned: false }),
				],
			},
		});

	it('asks how many charges, no more than three', () => {
		const character = c();
		const option = deriveSheet(character, graph).resourceOptions.find((o) => o.id === 'wand_burst');
		if (!option) throw new Error('the act');
		expect(option.costMax).toBe(3);
		const asked = activateOption(character, { option, effectRounds: 0 }, ctx());
		expect(asked.asks).toEqual([{ kind: 'amount', max: 3 }]);
	});

	it('casts at a level for each charge, under the item’s save DC, with no slot spent', () => {
		const character = c();
		const option = deriveSheet(character, graph).resourceOptions.find((o) => o.id === 'wand_burst');
		if (!option) throw new Error('the act');
		const out = activateOption(character, { option, effectRounds: 0, amount: 2 }, ctx());
		expect(out.asks).toContainEqual(
			expect.objectContaining({ kind: 'cast', spell: `spell:${S}:burst`, slotLevel: 4, dc: 15 }),
		);
		expect(out.character.play.resourcesSpent).toEqual({ [option.resourceId]: 2 });
		expect(out.character.play.spellSlotsSpent).toEqual({});
	});
});

describe.each([
	['srd-2014', 'SRD 5.1', '5e', undefined],
	['srd-2024', 'SRD 5.2.1', '5.5e', 3],
] as const)('%s: a Wand of Fireballs casts Fireball', (dir, source, system, cap) => {
	it('at level 2 + the charges spent, DC 15, as many charges as its text allows', async () => {
		const graph = await loadPacks(dir);
		const c = buildCharacter({
			system,
			build: {
				...buildCharacter({ system }).build,
				inventory: [
					inventoryRow({
						item: `item:${source}:wand_of_fireballs`,
						qty: 1,
						equipped: true,
						attuned: true,
					}),
				],
			},
		});
		const option = deriveSheet(c, graph).resourceOptions.find(
			(o) => o.id === 'wand_of_fireballs_cast',
		);
		expect(option).toMatchObject({ action: 'cast:fireball@2+x:dc15', cost: 'x' });
		expect(option?.costMax).toBe(cap);
	});
});
