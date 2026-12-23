import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
	shareContribution,
	shareFromCaster,
	effectiveCasterLevel,
	slotCountsFor,
	maxSpellLevel,
	preparedCap,
	slotPools,
	cantripDieMultiplier,
	slotToSpend,
	castableSlotLevels,
	preparedLeveledCount,
	canTogglePrepared,
	spellsFitBookGrants,
	spellbookCopyCost,
	type CastPool,
	type SlotTable,
	withGainedSlots,
} from './spellcasting';

/** A long-rest slot pool at one spell level, and the three-level ladder both slot suites read. */
const pool = (spellLevel: number, max: number): CastPool => ({
	id: `slot-${spellLevel}`,
	label: `Level ${spellLevel}`,
	spellLevel,
	max,
	recharge: 'long',
});
const pools = [pool(1, 4), pool(2, 3), pool(3, 2)];

it('uses a school grant before spending the general allowance', () => {
	const evocation = { level: 2, school: 'evocation' };
	const divination = { level: 2, school: 'divination' };
	const grants = [
		{ maxLevel: 2, count: 1 },
		{ maxLevel: 2, count: 1, school: 'evocation' },
	];
	expect(spellsFitBookGrants([evocation, divination], grants)).toBe(true);
	expect(spellsFitBookGrants([divination, divination], grants)).toBe(false);
	expect(spellbookCopyCost(2, 50)).toEqual({ hours: 2, gp: 50 });
	expect(spellbookCopyCost(2)).toEqual({ hours: 4, gp: 100 });
});

describe('cantrip damage scaling (A15 — 5/11/17 steps, both editions)', () => {
	it('steps the die multiplier at levels 5, 11, 17', () => {
		expect(cantripDieMultiplier(1)).toBe(1);
		expect(cantripDieMultiplier(4)).toBe(1);
		expect(cantripDieMultiplier(5)).toBe(2); // Fire Bolt 1d10 → 2d10
		expect(cantripDieMultiplier(10)).toBe(2);
		expect(cantripDieMultiplier(11)).toBe(3);
		expect(cantripDieMultiplier(16)).toBe(3);
		expect(cantripDieMultiplier(17)).toBe(4);
		expect(cantripDieMultiplier(20)).toBe(4);
	});
});

describe('caster level (multiclass)', () => {
	it('contributions round per share', () => {
		expect(shareContribution('full', 5)).toBe(5);
		expect(shareContribution('half', 5)).toBe(2); // ⌊5/2⌋
		expect(shareContribution('half_up', 5)).toBe(3); // ⌈5/2⌉ — Artificer
		expect(shareContribution('third', 7)).toBe(2); // ⌊7/3⌋ — EK/AT
		expect(shareContribution('none', 20)).toBe(0); // warlock/pact
	});

	it('sums contributions — NOT the senior class', () => {
		// Wizard 5 / Cleric 5 → level-10 full caster, not wizard-5
		expect(
			effectiveCasterLevel([
				{ share: 'full', level: 5 },
				{ share: 'full', level: 5 },
			]),
		).toBe(10);
		// Paladin 6 (half) / Fighter-EK 3 (third) → 3 + 1 = 4
		expect(
			effectiveCasterLevel([
				{ share: 'half', level: 6 },
				{ share: 'third', level: 3 },
			]),
		).toBe(4);
	});

	it('defaults share from the caster column; pact contributes nothing', () => {
		expect(shareFromCaster('full')).toBe('full');
		expect(shareFromCaster('half')).toBe('half');
		expect(shareFromCaster('pact')).toBe('none');
		expect(shareFromCaster(undefined)).toBe('none');
		// a pure warlock's shared level is 0 (its pact pool is separate)
		expect(effectiveCasterLevel([{ share: shareFromCaster('pact'), level: 9 }])).toBe(0);
	});

	it('effective level never exceeds total level (invariant)', () => {
		const share = fc.constantFrom('full', 'half', 'half_up', 'third', 'none');
		fc.assert(
			fc.property(fc.array(fc.record({ share, level: fc.integer({ min: 1, max: 20 }) })), (es) => {
				const total = es.reduce((n, e) => n + e.level, 0);
				return effectiveCasterLevel(es) <= total;
			}),
		);
	});
});

describe('slots + caps', () => {
	const full: SlotTable = new Map([
		[1, [2, 0, 0, 0, 0, 0, 0, 0, 0]],
		[5, [4, 3, 2, 0, 0, 0, 0, 0, 0]],
	]);
	const pact: SlotTable = new Map([[9, [0, 0, 0, 0, 2, 0, 0, 0, 0]]]);

	it('looks up slot counts (clamped) and max spell level', () => {
		expect(slotCountsFor(full, 5)).toEqual([4, 3, 2, 0, 0, 0, 0, 0, 0]);
		expect(maxSpellLevel(slotCountsFor(full, 5))).toBe(3);
		expect(maxSpellLevel(slotCountsFor(full, 1))).toBe(1); // wizard L1 → only 1st
		expect(maxSpellLevel(slotCountsFor(pact, 9))).toBe(5); // warlock L9 → 5th max
	});

	it('preparedCap prefers the class table, in either system', () => {
		expect(preparedCap(9, { system: '5.5e', abilityMod: 3, share: 'full', level: 5 })).toBe(9);
		expect(preparedCap(9, { system: '5e', abilityMod: 3, share: 'full', level: 5 })).toBe(9);
	});

	it('with no table row, 5e falls back to ITS formula (ability mod + effective level)', () => {
		expect(preparedCap(undefined, { system: '5e', abilityMod: 3, share: 'full', level: 5 })).toBe(
			8,
		);
		expect(preparedCap(undefined, { system: '5e', abilityMod: 3, share: 'half', level: 6 })).toBe(
			6,
		);
		// "minimum of one spell" — a dump-stat caster still prepares one
		expect(preparedCap(undefined, { system: '5e', abilityMod: -2, share: 'full', level: 1 })).toBe(
			1,
		);
	});

	it('5.5e states NO formula, so a missing row is UNKNOWN — never 2014 math', () => {
		// the whole point: silently reusing the 5e formula would mix the systems (compatibility.md)
		expect(preparedCap(undefined, { system: '5.5e', abilityMod: 3, share: 'full', level: 5 })).toBe(
			null,
		);
	});

	it('slotPools → one pool per non-empty level; warlock forces upcast', () => {
		const pools = slotPools(slotCountsFor(full, 5), { idPrefix: 'slot', recharge: 'long' });
		expect(pools.map((p) => [p.spellLevel, p.max])).toEqual([
			[1, 4],
			[2, 3],
			[3, 2],
		]);
		const pactPools = slotPools(slotCountsFor(pact, 9), {
			idPrefix: 'pact',
			recharge: 'short',
			forcedUpcast: true,
		});
		expect(pactPools).toHaveLength(1);
		expect(pactPools[0]).toMatchObject({
			spellLevel: 5,
			max: 2,
			recharge: 'short',
			forcedUpcast: true,
		});
	});
});

describe('slots a feature gave on top of the table', () => {
	it('join their level, and a level holds a bounded number whatever a file says', () => {
		expect(withGainedSlots([4, 3], { '2': 1, '3': 1 })).toEqual([4, 4, 1]);
		expect(withGainedSlots([4], { '1': 2 ** 32 })).toEqual([50]);
	});
});

describe('slotToSpend — which slot a cast consumes (A17)', () => {
	it('spends a slot of the spell own level when free', () => {
		expect(slotToSpend(2, pools, {})).toEqual({ key: '2' });
	});

	it('auto-fills from the lowest AVAILABLE slot ≥ the level (own level exhausted → next up)', () => {
		expect(slotToSpend(2, pools, { '2': 3 })).toEqual({ key: '3' });
	});

	it('cantrips (level 0) consume nothing', () => {
		expect(slotToSpend(0, pools, {})).toBeNull();
	});

	it('a pure-pact caster (warlock) spends from the Pact Magic pool', () => {
		const pact: CastPool = {
			id: 'pact-3',
			label: 'Pact',
			spellLevel: 3,
			max: 2,
			recharge: 'short',
			forcedUpcast: true,
		};
		// a warlock spell of any level ≤ the pact slot level spends one pact slot
		expect(slotToSpend(1, [pact], {})).toEqual({ key: 'pact' });
		expect(slotToSpend(3, [pact], {})).toEqual({ key: 'pact' });
		// exhausted → blocked; above the pact slot level → blocked
		// the WORDING is copy (UX-1) — what the test pins is that each case blocks, and that the block
		// names the level the player has to reason about
		expect(slotToSpend(1, [pact], { pact: 2 })).toMatchObject({ block: /Pact Magic/ });
		expect(slotToSpend(4, [pact], {})).toMatchObject({ block: /3rd level/ });
	});

	it('a true non-caster (no pool at all) is not gated', () => {
		expect(slotToSpend(1, [], {})).toBeNull();
	});

	it('blocks when the caster has leveled slots but none ≥ the level remain', () => {
		expect(slotToSpend(3, pools, { '3': 2 })).toMatchObject({ block: /3rd-level/ });
	});

	it('honours an explicit chosen slot (upcast picker) — spends THAT level, not the auto-lowest', () => {
		expect(slotToSpend(1, pools, {}, 3)).toEqual({ key: '3' }); // cast a lvl-1 spell from a lvl-3 slot
		expect(slotToSpend(2, pools, {}, 2)).toEqual({ key: '2' }); // choosing the base level is fine
	});

	it('blocks a chosen slot below the spell level, or a chosen-but-empty level (never downshifts)', () => {
		expect(slotToSpend(3, pools, {}, 1)).toEqual({
			block: { key: 'combat.slotRefusal.chosenTooLow', values: { chosen: 1, spell: 3 } },
		});
		expect(slotToSpend(1, pools, { '3': 2 }, 3)).toMatchObject({
			block: /No 3rd-level spell slots/,
		});
	});
});

describe('castableSlotLevels — the upcast picker options', () => {
	it('lists every open slot level ≥ the spell level, ascending', () => {
		expect(castableSlotLevels(1, pools, {})).toEqual([1, 2, 3]);
		expect(castableSlotLevels(2, pools, {})).toEqual([2, 3]);
	});

	it('drops an exhausted level and returns [] when nothing ≥ the level is open', () => {
		expect(castableSlotLevels(1, pools, { '1': 4 })).toEqual([2, 3]);
		expect(castableSlotLevels(3, pools, { '3': 2 })).toEqual([]);
	});

	it('is empty for a cantrip and excludes pact/forcedUpcast pools', () => {
		expect(castableSlotLevels(0, pools, {})).toEqual([]);
		const pact: CastPool = {
			id: 'pact-1',
			label: 'Pact',
			spellLevel: 3,
			max: 2,
			recharge: 'short',
			forcedUpcast: true,
		};
		expect(castableSlotLevels(1, [pact], {})).toEqual([]);
	});
});

describe('prepared cap helpers (D13 — shared by combat + spellbook)', () => {
	// Deliberately asymmetric — two that count against one that does not. With one of each the
	// expected number is 1 whether the exclusion works or is inverted, which is what a mutation
	// dropping the `!` proved: the test's own name was the only thing asserting it.
	const spells = [
		{ prepared: true, alwaysPrepared: false }, // counts
		{ prepared: true, alwaysPrepared: false }, // counts
		{ prepared: true, alwaysPrepared: true }, // always → free, never counted
		{ prepared: false, alwaysPrepared: false }, // not prepared
	];
	it('preparedLeveledCount counts only leveled prepared spells (excludes always-prepared)', () => {
		expect(preparedLeveledCount(spells)).toBe(2);
	});
	it('canTogglePrepared refuses cantrips with a message', () => {
		const r = canTogglePrepared({ prepared: false, alwaysPrepared: false }, true, 5, 0);
		expect(r.ok).toBe(false);
		expect(r).toHaveProperty('message');
	});
	it('canTogglePrepared refuses always-prepared and says why', () => {
		expect(canTogglePrepared({ prepared: true, alwaysPrepared: true }, false, 5, 0)).toEqual({
			ok: false,
			message: { key: 'combat.notice.alwaysPrepared' },
		});
	});
	it('canTogglePrepared blocks preparing over the cap but always allows UN-preparing', () => {
		expect(canTogglePrepared({ prepared: false, alwaysPrepared: false }, false, 3, 3).ok).toBe(
			false,
		);
		// already prepared → unprepare is fine even at the cap
		expect(canTogglePrepared({ prepared: true, alwaysPrepared: false }, false, 3, 3)).toEqual({
			ok: true,
		});
	});
});
