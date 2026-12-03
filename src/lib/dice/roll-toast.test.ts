/*
 * The roll-toast model. Not a rendering test — what's asserted here is the judgement the model makes
 * on the caller's behalf: which rolls count, what the big number is, and how a volley sums up.
 */
import { describe, it, expect } from 'vitest';
import { foldDice, rollToastModel } from './roll-toast';
import { DIE_ROLE, type RolledDie } from '#lib/rules/dice.ts';
import { rehydrateLogEntry, type RollLogEntry } from '#lib/combat/roll.ts';

/** A catalog that answers every key with it, so the model is asserted on WHICH sentence it asks for
 *  rather than on the English in it. */
const t = (key: string, o?: { values?: Record<string, string | number> }) =>
	`«${key.split('.').pop()}${o?.values ? `:${Object.values(o.values).join(',')}` : ''}»`;

const check: RollLogEntry = rehydrateLogEntry({
	label: 'Perception',
	expr: 'd20(14) +4',
	total: 18,
	natural: 14,
});

const hit = (natural: number, dmg = 9): RollLogEntry =>
	rehydrateLogEntry({
		label: 'Longsword',
		expr: `d20(${natural}) +7`,
		total: natural + 7,
		natural,
		damage: [{ type: 'slashing', expr: 'd8(6) +3', total: dmg }],
	});

describe('rollToastModel', () => {
	it('a roll with no damage has no damage half, and the big number is the roll', () => {
		const m = rollToastModel(check, t);
		expect(m.damaging).toBe(false);
		expect(m.total).toBe(18);
		expect(m.attacks).toHaveLength(1);
		expect(m.attacks[0]?.damage).toEqual([]);
	});

	it('puts the kept advantage d20 back at the front and keeps the dropped one', () => {
		const m = rollToastModel(
			rehydrateLogEntry({
				label: 'Longsword',
				expr: ' +5',
				total: 19,
				advantageRoll: { kept: 14, dropped: 7 },
			}),
			t,
		);
		expect(m.attacks[0]?.chips[0]).toMatchObject({ sides: 20, value: 14 });
		expect(m.attacks[0]?.dropped).toBe(7);
		expect(m.attacks[0]?.mod).toBe(5);
	});

	it('an attack shows its damage as the big number, not the to-hit', () => {
		const m = rollToastModel(hit(14), t);
		expect(m.damaging).toBe(true);
		expect(m.attacks[0]?.subtotal).toBe(21);
		expect(m.total).toBe(9);
	});

	it('splits a damage part into its dice and the flat mod folded in', () => {
		const part = rollToastModel(hit(14), t).attacks[0]?.damage[0];
		expect(part?.type).toBe('slashing');
		expect(part?.chips.map((c) => c.value)).toEqual([6]);
		expect(part?.mod).toBe(3);
	});

	it('a nat 1 misses — its damage is left out of the total', () => {
		const m = rollToastModel(hit(1), t);
		expect(m.attacks[0]?.natural).toBe(1);
		expect(m.total).toBe(0);
	});

	it('a volley gets a line each, per-type sums, and one grand total', () => {
		const m = rollToastModel([hit(13, 9), hit(20, 12), hit(4, 7)], t);
		expect(m.attacks).toHaveLength(3);
		expect(m.byType).toEqual([{ type: 'slashing', total: 28 }]);
		expect(m.total).toBe(28);
	});

	it('a missed attack drops out of the volley’s per-type sums too', () => {
		const m = rollToastModel([hit(13, 9), hit(1, 12)], t);
		expect(m.byType).toEqual([{ type: 'slashing', total: 9 }]);
		expect(m.total).toBe(9);
	});

	it('keeps per-type order as the lines read, not alphabetical', () => {
		const volley: RollLogEntry[] = [
			{
				label: 'Flurry of Blows',
				expr: 'd20(13) +7',
				total: 20,
				natural: 13,
				damage: [
					{ type: 'bludgeoning', expr: 'd6(5) +4', total: 9 },
					{ type: 'radiant', expr: 'd4(3)', total: 3 },
				],
			},
			{
				label: 'Flurry of Blows',
				expr: 'd20(9) +7',
				total: 16,
				natural: 9,
				damage: [{ type: 'radiant', expr: 'd4(2)', total: 2 }],
			},
		].map(rehydrateLogEntry);
		expect(rollToastModel(volley, t).byType.map((t) => t.type)).toEqual(['bludgeoning', 'radiant']);
	});

	it('a single roll gets no footer — the big number already is the sum', () => {
		expect(rollToastModel(hit(14), t).byType).toEqual([]);
	});

	// a line from before `Rolled` carried its dice stores them nowhere but the rendered string — for
	// the row AND for every damage part under it. Rehydrating only the row would give a reloaded
	// attack its d20 back while its damage pills stayed empty.
	it('a roll read back off disk gets its damage dice back, not just the to-hit', () => {
		const m = rollToastModel(
			rehydrateLogEntry({
				label: 'Greataxe',
				expr: 'd20(14) +6',
				total: 20,
				natural: 14,
				damage: [{ type: 'slashing', expr: 'd12(7) +3', total: 10 }],
			}),
			t,
		);
		expect(m.attacks[0]?.chips.map((c) => c.sides)).toEqual([20]);
		expect(m.attacks[0]?.damage[0]?.chips.map((c) => c.value)).toEqual([7]);
		expect(m.attacks[0]?.damage[0]?.mod).toBe(3);
	});

	// a Fireball has damage and no to-hit — the target saves, not you. The card must not draw an empty
	// "to hit" column reading 0 beside it (the unfinished-card look the roller spec rejects).
	it('says a damage-only roll has no test half', () => {
		const fireball = rollToastModel(
			rehydrateLogEntry({
				label: 'Fireball',
				expr: '',
				total: 0,
				damage: [{ type: 'fire', expr: 'd6(4) + d6(5)', total: 9 }],
			}),
			t,
		);
		expect(fireball.tested).toBe(false);
		expect(fireball.damaging).toBe(true);
		expect(fireball.total).toBe(9);

		const attack = rollToastModel(
			rehydrateLogEntry({
				label: 'Longsword',
				expr: 'd20(14) +7',
				total: 21,
				damage: [{ type: 'slashing', expr: 'd8(8) +4', total: 12 }],
			}),
			t,
		);
		expect(attack.tested).toBe(true);
	});
});

describe('foldDice', () => {
	const die = (sides: number, sign: 1 | -1 = 1): RolledDie => ({
		sides,
		value: 1,
		face: 1,
		sign,
		detail: '1',
		role: DIE_ROLE.bonus,
	});
	it('counts a pool and leaves the d20 to its own pill', () => {
		expect(foldDice([die(20), die(6), die(6), die(8)])).toBe('1d8 + 2d6');
	});
	it('keeps a Bane d4 apart from a Bless d4', () => {
		expect(foldDice([die(4), die(4, -1)])).toBe('1d4 − 1d4');
	});
});
