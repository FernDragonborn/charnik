import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
	abilityModifier,
	proficiencyBonus,
	savingThrow,
	skillCheck,
	passiveScore,
	initiative,
	spellSaveDC,
	spellAttackBonus,
	unarmoredAC,
	armoredAC,
	maxHpForClass,
	carryingCapacity,
	hitDiceRecoveredOnLongRest,
	hitDiceRecovery,
	ABILITY_SCORE_CLAMP,
} from './core';
import { NOTE_KEY } from './pipeline';

describe('primitives (golden SRD values)', () => {
	it('ability modifier', () => {
		expect(abilityModifier(1)).toBe(-5);
		expect(abilityModifier(8)).toBe(-1);
		expect(abilityModifier(10)).toBe(0);
		expect(abilityModifier(11)).toBe(0);
		expect(abilityModifier(15)).toBe(2);
		expect(abilityModifier(20)).toBe(5);
		expect(abilityModifier(30)).toBe(10);
	});

	it('ability-score clamp is a core rule (0..30, both editions) — not owned by the effects module', () => {
		// lives here so the cap survives even with src/lib/effects/ removed; the effects fold imports it
		expect(ABILITY_SCORE_CLAMP).toEqual({ min: 0, max: 30 });
	});

	it('proficiency bonus by level', () => {
		expect([1, 4, 5, 8, 9, 12, 13, 16, 17, 20].map(proficiencyBonus)).toEqual([
			2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
		]);
	});
});

// Deliberately NOT parameterized over the system: none of these formulas takes one, so a
// per-edition run executes the identical body twice and proves nothing — a mutation to
// `carryingCapacity`'s edition branch would survive this block entirely. The divergences are
// asserted below, where they live.
describe('system-agnostic formulas', () => {
	it('saving throw = ability mod (+ proficiency if proficient)', () => {
		const prof = savingThrow({ ability: 'dex', score: 16, level: 5, proficient: true });
		expect(prof.value).toBe(6); // +3 DEX + 3 prof
		const noProf = savingThrow({ ability: 'dex', score: 16, level: 5, proficient: false });
		expect(noProf.value).toBe(3);
		// the trace explains it
		expect(prof.trace.map((c) => c.source)).toEqual(['DEX mod', 'Proficiency']);
	});

	it('skill: expertise doubles proficiency, the partial rung adds half of it', () => {
		expect(skillCheck({ ability: 'dex', score: 16, level: 5, proficient: true }).value).toBe(6);
		expect(skillCheck({ ability: 'dex', score: 16, level: 5, expertise: true }).value).toBe(9);
		// prof is +3 at level 5, which is where the two roundings part company: 1 against 2
		const partial = (rounding: 'down' | 'up') =>
			skillCheck({
				ability: 'dex',
				score: 16,
				level: 5,
				partial: {
					rounding,
					source: rounding === 'up' ? 'Remarkable Athlete' : 'Jack of All Trades',
				},
			});
		expect(partial('down').value).toBe(4);
		expect(partial('up').value).toBe(5);
		expect(skillCheck({ ability: 'dex', score: 16, level: 5 }).value).toBe(3);
	});

	it('the partial rung is credited to the feature that granted it, not to another one', () => {
		// the whole reason the rung is an object: a boolean would spend every half-proficiency as
		// Jack of All Trades', and 2014 Remarkable Athlete would be the wrong number under the
		// wrong name
		const trace = skillCheck({
			ability: 'str',
			score: 10,
			level: 5,
			partial: { rounding: 'up', source: 'Remarkable Athlete' },
		}).trace;
		expect(trace.map((c) => c.source)).toContain('Remarkable Athlete');
		// a content row's own word carries no catalog key — it is already in the player's language
		expect(trace.find((c) => c.source === 'Remarkable Athlete')?.key).toBeUndefined();
	});

	it('passive score = 10 + check bonus', () => {
		const perception = skillCheck({ ability: 'wis', score: 14, level: 1, proficient: true });
		expect(passiveScore(perception).value).toBe(14); // 10 + (2 wis + 2 prof)
	});

	it('initiative = DEX mod', () => {
		expect(initiative({ dexScore: 18, level: 1 }).value).toBe(4);
	});

	it('spell DC and attack (wizard INT 16, level 1)', () => {
		expect(spellSaveDC({ ability: 'int', score: 16, level: 1 }).value).toBe(13); // 8+2+3
		expect(spellAttackBonus({ ability: 'int', score: 16, level: 1 }).value).toBe(5); // 2+3
	});

	it('AC: unarmored, and armor with dex caps', () => {
		expect(unarmoredAC({ dexScore: 14 }).value).toBe(12);
		expect(armoredAC({ armorBaseAc: 11, dexScore: 14, dexCap: null }).value).toBe(13); // leather
		expect(armoredAC({ armorBaseAc: 15, dexScore: 18, dexCap: 2 }).value).toBe(17); // half plate
		expect(armoredAC({ armorBaseAc: 16, dexScore: 18, dexCap: 0 }).value).toBe(16); // chain mail
	});

	it('AC: heavy armor ignores DEX entirely — a negative DEX must NOT lower AC (A1)', () => {
		// plate (18) on a DEX 8 (mod −1) character: heavy armor gives no DEX bonus AND no penalty
		expect(armoredAC({ armorBaseAc: 18, dexScore: 8, dexCap: 0 }).value).toBe(18);
		// medium armor: the cap is only an upper bound, so a negative DEX mod still applies
		expect(armoredAC({ armorBaseAc: 14, dexScore: 8, dexCap: 2 }).value).toBe(13);
		// light armor: full negative mod applies too
		expect(armoredAC({ armorBaseAc: 11, dexScore: 8, dexCap: null }).value).toBe(10);
	});

	it('max HP (SRD fixed): barbarian d12 L3 CON 14, wizard d6 L1 CON 12', () => {
		expect(
			maxHpForClass({ hitDie: 'd12', level: 3, conScore: 14, includesCharacterLevel1: true }).value,
		).toBe(32);
		expect(
			maxHpForClass({ hitDie: 'd6', level: 1, conScore: 12, includesCharacterLevel1: true }).value,
		).toBe(7);
	});

	it('each level adds at least 1 HP, however low CON is', () => {
		// d6 with CON 1 (−5): level 1 is 6−5 = 1, each later level 4−5 = −1 → 1
		const hp = maxHpForClass({
			hitDie: 'd6',
			level: 3,
			conScore: 1,
			includesCharacterLevel1: true,
		});
		expect(hp.value).toBe(3);
		expect(hp.trace.some((c) => c.key === 'provenance.source.hpPerLevelFloor')).toBe(true);
		// a CON that never cancels a die leaves no floor line in the trace
		const fine = maxHpForClass({
			hitDie: 'd6',
			level: 3,
			conScore: 8,
			includesCharacterLevel1: true,
		});
		expect(fine.trace.some((c) => c.key === 'provenance.source.hpPerLevelFloor')).toBe(false);
	});

	it('multiclass HP: only the first class gets the max hit die (A2)', () => {
		// Fighter 3 / Wizard 2, CON 14 (+2). Fighter is the level-1 class → max die.
		// Fighter d10: 10 + 6 + 6 = 22 dice + CON 2×3 = 6 → 28
		const fighter = maxHpForClass({
			hitDie: 'd10',
			level: 3,
			conScore: 14,
			includesCharacterLevel1: true,
		});
		expect(fighter.value).toBe(28);
		// Wizard d6 multiclassed in: EVERY level is avg-up (4+4=8) + CON 2×2 = 4 → 12 (NOT 6 on level 1)
		const wizard = maxHpForClass({
			hitDie: 'd6',
			level: 2,
			conScore: 14,
			includesCharacterLevel1: false,
		});
		expect(wizard.value).toBe(12);
		expect(fighter.value + wizard.value).toBe(40); // 42 would be a +2 overcount
	});

	it('carrying capacity = STR × 15', () => {
		expect(carryingCapacity({ strScore: 15, system: '5e' }).value).toBe(225);
	});
});

describe('edition divergence', () => {
	it('encumbrance tiers are a 5e-only variant (5.5e drops speed instead)', () => {
		// key + params, not just `text`: the translated UI renders the PARAMS, so asserting only
		// the English sentence leaves the number a Ukrainian player sees unguarded — a mutation to
		// `params.lb` would survive exactly here
		expect(carryingCapacity({ strScore: 15, system: '5e' }).notes).toEqual([
			{ text: 'Encumbered at 75 lb (−10 ft)', key: NOTE_KEY.encumbered, params: { lb: 75 } },
			{
				text: 'Heavily encumbered at 150 lb (−20 ft)',
				key: NOTE_KEY.heavilyEncumbered,
				params: { lb: 150 },
			},
		]);
		expect(carryingCapacity({ strScore: 15, system: '5.5e' }).notes?.map((n) => n.text)).toEqual([
			'Over capacity → speed 5 ft',
		]);
	});

	it('long-rest Hit Dice recovery: 5e = half (min 1), 5.5e = all', () => {
		// SRD 5.1: "half of the character's total number of them (minimum of one die)"
		expect(hitDiceRecoveredOnLongRest('5e', 8)).toBe(4);
		expect(hitDiceRecoveredOnLongRest('5e', 5)).toBe(2); // floor
		expect(hitDiceRecoveredOnLongRest('5e', 1)).toBe(1); // min one die
		// SRD 5.2.1: "regain all lost Hit Points and all spent Hit Point Dice"
		expect(hitDiceRecoveredOnLongRest('5.5e', 8)).toBe(8);
		expect(hitDiceRecoveredOnLongRest('5.5e', 1)).toBe(1);
		expect(hitDiceRecoveredOnLongRest('5e', 0)).toBe(0); // no dice → nothing
	});

	it('which Hit Dice a long rest returns: the choice, clamped — else largest first', () => {
		const pools = [
			{ die: 'd12', max: 3 },
			{ die: 'd6', max: 3 },
		];
		const spent = { d12: 3, d6: 2 };
		expect(hitDiceRecovery(pools, spent, 3)).toEqual({ d12: 3 });
		expect(hitDiceRecovery(pools, spent, 4)).toEqual({ d12: 3, d6: 1 });
		expect(hitDiceRecovery(pools, spent, 3, { d12: 1, d6: 2 })).toEqual({ d12: 1, d6: 2 });
		// a choice cannot return a die that was never spent, nor more than the budget
		expect(hitDiceRecovery(pools, spent, 3, { d12: 1, d6: 9 })).toEqual({ d12: 1, d6: 2 });
		expect(hitDiceRecovery(pools, spent, 2, { d12: 3, d6: 2 })).toEqual({ d12: 2 });
		expect(hitDiceRecovery(pools, {}, 3)).toEqual({});
	});
});

describe('invariants (fast-check)', () => {
	it('ability modifier matches floor((s-10)/2) and is monotonic over 1..30', async () => {
		await fc.assert(
			fc.property(fc.integer({ min: 1, max: 30 }), (s) => {
				expect(abilityModifier(s)).toBe(Math.floor((s - 10) / 2));
			}),
		);
		for (let s = 2; s <= 30; s++)
			expect(abilityModifier(s)).toBeGreaterThanOrEqual(abilityModifier(s - 1));
	});

	it('proficiency bonus stays in +2..+6 for levels 1..20', async () => {
		await fc.assert(
			fc.property(fc.integer({ min: 1, max: 20 }), (lvl) => {
				const p = proficiencyBonus(lvl);
				expect(p).toBeGreaterThanOrEqual(2);
				expect(p).toBeLessThanOrEqual(6);
			}),
		);
	});

	it('a proficient save always equals mod + proficiency', async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 1, max: 30 }),
				fc.integer({ min: 1, max: 20 }),
				(score, level) => {
					const st = savingThrow({ ability: 'con', score, level, proficient: true });
					expect(st.value).toBe(abilityModifier(score) + proficiencyBonus(level));
				},
			),
		);
	});
});
