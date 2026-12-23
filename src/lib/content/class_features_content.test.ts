import { describe, it, expect } from 'vitest';
import { type ContentGraph } from './loader';
import { loadPacks } from '../../test-support/real-content';
import {
	ABILITIES,
	newCharacter,
	characterSchema,
	type Character,
	classRow,
	inventoryRow,
} from '../character/schema';
import { deriveSheet } from '../character/derive';
import { characterFeatures, featureKey, featureLanguages } from '../character/features';
import { optionsOf } from './options';
import { withCastSlot } from '../effects/context';
import { spellEntries } from '../character/spellcasting';
import { preparedTalliesByClass } from '../combat/spells';
import { levelLadderIssues } from './level-gate';
import { rollEffectsFor } from '../combat/roll';
import { attackNotes, computeAttacks, formatDamageParts } from '../combat/helpers';
import { expertiseBudget, halfFeatAbilities } from '../build/derive';
import { EFFECT_KIND, parseToken, splitGuard } from '../effects/token-parser';
import { isEffectTargetSupported } from '../character/derive-targets';
import { rest, restOptionGroups } from '../play/rests';

/*
 * Guards SHIPPED class-feature effect tokens (EFX-E4 authoring): a barbarian must derive the Rage
 * uses pool from `barbarian_rage`'s authored `grant_resource:rage:step(...)`. Pins the RAW use
 * counts per level in BOTH editions — including the 5.1-only `20->inf` → ∞ (the ∞-render case).
 * Reads the real shipped files, so a wiped/typo'd token fails here.
 */
const loadEdition = (pack: string): Promise<ContentGraph> => loadPacks(pack);

function charOf(source: string, system: '5e' | '5.5e', classId: string, level: number): Character {
	const c = newCharacter('grog', 'Grog', system);
	c.build.classes = [classRow({ class: `class:${source}:${classId}`, level })];
	return characterSchema.parse(c);
}
const barbarian = (source: string, system: '5e' | '5.5e', level: number) =>
	charOf(source, system, 'barbarian', level);

/** How many attacks one Attack action makes, for a single-class character of that level. */
function attacksOf(
	graph: ContentGraph,
	source: string,
	system: '5e' | '5.5e',
	classId: string,
	level: number,
): number {
	return deriveSheet(charOf(source, system, classId, level), graph).attacksPerAction.value;
}

function rollFormula(
	graph: ContentGraph,
	source: string,
	system: '5e' | '5.5e',
	classId: string,
	level: number,
	rollId: string,
): string | undefined {
	const sheet = deriveSheet(charOf(source, system, classId, level), graph);
	return sheet.facts.rolls.find((r) => r.id === rollId)?.formula;
}

function rageMax(
	graph: ContentGraph,
	source: string,
	system: '5e' | '5.5e',
	level: number,
): number {
	const sheet = deriveSheet(barbarian(source, system, level), graph);
	return sheet.resources.find((r) => r.id === 'rage')?.max ?? -1;
}

describe('shipped class features · Rage resource (EFX-E4)', () => {
	it('5.5e (SRD 5.2.1): Rage uses step 1→2, 3→3, 6→4, 12→5, 17→6, capped at 6', async () => {
		const g = await loadEdition('srd-2024');
		expect(rageMax(g, 'SRD 5.2.1', '5.5e', 1)).toBe(2);
		expect(rageMax(g, 'SRD 5.2.1', '5.5e', 6)).toBe(4);
		expect(rageMax(g, 'SRD 5.2.1', '5.5e', 20)).toBe(6); // no unlimited in 2024
	});

	it('5e (SRD 5.1): same ladder but level 20 = Unlimited (∞)', async () => {
		const g = await loadEdition('srd-2014');
		expect(rageMax(g, 'SRD 5.1', '5e', 1)).toBe(2);
		expect(rageMax(g, 'SRD 5.1', '5e', 12)).toBe(5);
		expect(rageMax(g, 'SRD 5.1', '5e', 20)).toBe(Infinity); // 20->inf terminal
	});

	it('recharge per edition: 2024 Rage regains one on a short rest (short_one), 2014 on a long rest', async () => {
		const rechargeOf = (g: ContentGraph, source: string, system: '5e' | '5.5e') =>
			deriveSheet(barbarian(source, system, 3), g).resources.find((r) => r.id === 'rage')?.recharge;
		// SRD 5.2.1: "regain one expended use when you finish a Short Rest, all on a Long Rest"
		// `short_one` on disk IS "short rest, one use back" in the model (rules/recharge.ts)
		expect(rechargeOf(await loadEdition('srd-2024'), 'SRD 5.2.1', '5.5e')).toEqual({
			trigger: 'short',
			amount: '1',
		});
		// SRD 5.1: "must finish a long rest before you can rage again"
		expect(rechargeOf(await loadEdition('srd-2014'), 'SRD 5.1', '5e')).toEqual({
			trigger: 'long',
			amount: 'all',
		});
	});
});

describe('shipped class features · Persistent Rage regain at combat start', () => {
	it('5.5e: Barb 15 grants the once/long-rest gate + a restore_resource:rage option gated to combat start', async () => {
		const g = await loadEdition('srd-2024');
		const c = barbarian('SRD 5.2.1', '5.5e', 15);
		const out = deriveSheet(c, g);
		// the "once per Long Rest" gate resource
		const gate = out.resources.find((r) => r.id === 'persistent_rage');
		expect(gate?.max).toBe(1);
		expect(gate?.recharge).toEqual({ trigger: 'long', amount: 'all' });
		// the regain option restores ALL rage, spends the gate, and is greyed OUTSIDE combat
		const opt = out.resourceOptions.find((o) => o.id === 'barbarian_persistent_rage_regain');
		expect(opt?.resourceId).toBe('persistent_rage');
		expect(opt?.action).toBe('restore_resource:rage');
		expect(opt?.available).toBe(false); // not at initiative
		// at initiative (first combat round) the window opens
		c.play.inCombat = true;
		c.play.round = 1;
		const inCombat = deriveSheet(c, g).resourceOptions.find(
			(o) => o.id === 'barbarian_persistent_rage_regain',
		);
		expect(inCombat?.available).toBe(true);
	});

	it('5.5e: a barbarian below level 15 has neither the gate nor the regain option', async () => {
		const s = deriveSheet(barbarian('SRD 5.2.1', '5.5e', 5), await loadEdition('srd-2024'));
		expect(s.resources.some((r) => r.id === 'persistent_rage')).toBe(false);
		expect(s.resourceOptions.some((o) => o.id === 'barbarian_persistent_rage_regain')).toBe(false);
	});
});

describe('shipped class feature · Uncanny Metabolism MULTI-action regain at combat start', () => {
	it('5.5e: Monk 2 gets the once/long gate + a combat-start option that regains focus AND heals (MA die + level)', async () => {
		const g = await loadEdition('srd-2024');
		const c = charOf('SRD 5.2.1', '5.5e', 'monk', 2);
		const out = deriveSheet(c, g);
		const gate = out.resources.find((r) => r.id === 'uncanny_metabolism');
		expect(gate?.max).toBe(1);
		expect(gate?.recharge).toEqual({ trigger: 'long', amount: 'all' });
		// the MULTI-action: `;`-separated → regain all focus THEN heal Martial-Arts-die (d6 @ L2) + level
		const opt = out.resourceOptions.find((o) => o.id === 'monk_uncanny_metabolism_regain');
		expect(opt?.resourceId).toBe('uncanny_metabolism');
		expect(opt?.action).toBe('restore_resource:focus;heal:1d6+2');
		expect(opt?.actionType).toBe('free');
		expect(opt?.available).toBe(false); // not at initiative
		c.play.inCombat = true;
		c.play.round = 1;
		const inCombat = deriveSheet(c, g).resourceOptions.find(
			(o) => o.id === 'monk_uncanny_metabolism_regain',
		);
		expect(inCombat?.available).toBe(true);
	});

	it('5.5e: the Martial-Arts die in the multi-action heal scales with monk level (d10 + 11 at L11)', async () => {
		const opt = deriveSheet(
			charOf('SRD 5.2.1', '5.5e', 'monk', 11),
			await loadEdition('srd-2024'),
		).resourceOptions.find((o) => o.id === 'monk_uncanny_metabolism_regain');
		expect(opt?.action).toBe('restore_resource:focus;heal:1d10+11');
	});
});

describe('shipped Rage damage is scoped to Strength, per edition (RAGE-SCOPE)', () => {
	// The bonus rides the ROLL path, matched against the attack's own scopes — a weapon's tags, its
	// id, and the ability it resolved from. So the assertion is the same one the sheet makes when a
	// player presses an attack: does this bonus reach THIS attack?
	const rageDamage = (sheet: ReturnType<typeof deriveSheet>, scopes: string[]) =>
		rollEffectsFor(sheet.facts, 'damage', new Set(scopes)).flat;

	const raging = (g: ContentGraph, source: string, system: '5e' | '5.5e', level: number) => {
		const c = barbarian(source, system, level);
		c.play.effects = [
			{ iid: 'r1', label: 'Rage', effects: ['apply_condition:rage'], positive: true },
		];
		return deriveSheet(characterSchema.parse(c), g);
	};

	it('2014: "a melee weapon attack using Strength" — both halves, or nothing', async () => {
		const s = raging(await loadEdition('srd-2014'), 'SRD 5.1', '5e', 1);
		expect(rageDamage(s, ['melee', 'str', 'greataxe'])).toBe(2); // a greataxe swung with STR
		expect(rageDamage(s, ['melee', 'dex', 'rapier'])).toBe(0); // finesse taken with DEX
		expect(rageDamage(s, ['ranged', 'dex', 'shortbow'])).toBe(0); // Crawford: melee only
		expect(rageDamage(s, ['melee', 'str', 'unarmed_strike'])).toBe(2); // fists are a melee attack
	});

	it('2024: "an attack using Strength", weapon or Unarmed Strike — no melee half', async () => {
		const s = raging(await loadEdition('srd-2024'), 'SRD 5.2.1', '5.5e', 1);
		expect(rageDamage(s, ['melee', 'str', 'greataxe'])).toBe(2);
		expect(rageDamage(s, ['melee', 'dex', 'rapier'])).toBe(0);
		expect(rageDamage(s, ['melee', 'str', 'unarmed_strike'])).toBe(2);
		// a thrown weapon still resolves from Strength, and 2024 dropped the word "melee"
		expect(rageDamage(s, ['thrown', 'str', 'handaxe'])).toBe(2);
	});

	it('scales with barbarian level, and reaches no attack at all when not raging', async () => {
		const g = await loadEdition('srd-2024');
		expect(rageDamage(raging(g, 'SRD 5.2.1', '5.5e', 9), ['str'])).toBe(3);
		expect(rageDamage(raging(g, 'SRD 5.2.1', '5.5e', 16), ['str'])).toBe(4);
		const calm = deriveSheet(barbarian('SRD 5.2.1', '5.5e', 16), g);
		expect(rageDamage(calm, ['melee', 'str', 'greataxe'])).toBe(0);
	});
});

describe('shipped Rage buff · Enter Rage (N2 · a feature action)', () => {
	// Derive a barbarian WITH the rage condition applied (what "Enter Rage" → apply_effect:rage does).
	const raging = (g: ContentGraph, source: string, system: '5e' | '5.5e', level: number) => {
		const c = barbarian(source, system, level);
		c.play.effects = [
			{ iid: 'r1', label: 'Rage', effects: ['apply_condition:rage'], positive: true },
		];
		return deriveSheet(characterSchema.parse(c), g);
	};

	it.each([['srd-2024', 'SRD 5.2.1', '5.5e'] as const, ['srd-2014', 'SRD 5.1', '5e'] as const])(
		'%s: a barbarian has an "Enter Rage" bonus-action option that spends a rage use',
		async (dir, source, system) => {
			const sheet = deriveSheet(barbarian(source, system, 1), await loadEdition(dir));
			const opt = sheet.resourceOptions.find((o) => o.id === 'barbarian_rage_enter');
			expect(opt?.resourceId).toBe('rage');
			expect(opt?.action).toBe('apply_effect:rage');
			expect(opt?.actionType).toBe('bonus_action');
			expect(opt?.cost).toBe(1);
		},
	);

	it.each([['srd-2024', 'SRD 5.2.1', '5.5e'] as const, ['srd-2014', 'SRD 5.1', '5e'] as const])(
		'%s: raging grants b/p/s resistance + advantage on Strength saves',
		async (dir, source, system) => {
			const s = raging(await loadEdition(dir), source, system, 1);
			expect([...s.damageSensitivities.resist].sort()).toEqual([
				'bludgeoning',
				'piercing',
				'slashing',
			]);
			expect(s.facts.advantage.some((a) => a.target === 'save.str')).toBe(true);
		},
	);

	it('5.5e: rage damage bonus scales +2 → +3 (L9) → +4 (L16) as a damage roll fact', async () => {
		const g = await loadEdition('srd-2024');
		const rageDamage = (level: number) =>
			raging(g, 'SRD 5.2.1', '5.5e', level).facts.numeric.find((f) => f.target === 'damage')
				?.amount;
		expect(rageDamage(1)).toBe(2);
		expect(rageDamage(9)).toBe(3);
		expect(rageDamage(16)).toBe(4);
	});
});

describe('shipped feat · Savage Attacker damage-reroll marker (N2)', () => {
	it('grants a data-driven `damage_reroll` fact labelled from the feat name (2024 origin feat)', async () => {
		const g = await loadEdition('srd-2024');
		const c = charOf('SRD 5.2.1', '5.5e', 'fighter', 1);
		c.build.feats = ['feat:SRD 5.2.1:savage_attacker'];
		const sheet = deriveSheet(c, g);
		// the combat layer reads THIS to offer the once-per-turn reroll; the source is the feat's own
		// name (name_en), so the button label is data-driven — no id/string hardcoded in code.
		expect(sheet.facts.damageReroll.map((d) => d.source)).toEqual(['Savage Attacker']);
	});
});

describe('shipped class feature · Perfect Focus auto-regain on initiative (regain_on_initiative)', () => {
	it('5.5e: Monk 15 carries a regain_on_initiative fact restoring Focus up to 4', async () => {
		const s = deriveSheet(charOf('SRD 5.2.1', '5.5e', 'monk', 15), await loadEdition('srd-2024'));
		expect(s.facts.initiativeRegain).toContainEqual({
			id: 'focus',
			upTo: 4,
			source: 'Perfect Focus',
		});
	});
	it('5.5e: a monk below level 15 has no initiative-regain', async () => {
		const s = deriveSheet(charOf('SRD 5.2.1', '5.5e', 'monk', 5), await loadEdition('srd-2024'));
		expect(s.facts.initiativeRegain).toEqual([]);
	});
});

/*
 * Both Champion crit features are numbers rather than prose now, and they are the only shipped
 * consumer of `crit_threshold` — parameterized over both editions, because each states the same
 * faces in its own words and a converter that dropped one would leave the other passing.
 */
describe('shipped class feature · Improved / Superior Critical (crit_threshold)', () => {
	const championAt = async (system: '5e' | '5.5e', pack: string, source: string, level: number) => {
		const c = charOf(source, system, 'fighter', level);
		const [only] = c.build.classes;
		if (only) only.subclass = `subclass:${source}:champion`;
		return deriveSheet(c, await loadEdition(pack)).critThreshold.value;
	};

	for (const [system, pack, source] of [
		['5e', 'srd-2014', 'SRD 5.1'],
		['5.5e', 'srd-2024', 'SRD 5.2.1'],
	] as const) {
		it(`${system}: 20 before level 3, 19 from Improved, 18 from Superior`, async () => {
			expect(await championAt(system, pack, source, 2)).toBe(20);
			expect(await championAt(system, pack, source, 3)).toBe(19);
			// …and at 15 BOTH features are active: `cap` takes the lower, so they cannot stack into 17
			expect(await championAt(system, pack, source, 15)).toBe(18);
		});
	}

	it('2014 Remarkable Athlete adds half prof ROUNDED UP to STR/DEX/CON, under its own name', async () => {
		// the rung it needed: Jack of All Trades rounds DOWN, so spending this one as that one is a
		// wrong number wearing another feature's name. At level 7 prof is +3 — where the two part.
		const c = charOf('SRD 5.1', '5e', 'fighter', 7);
		const [only] = c.build.classes;
		if (only) only.subclass = 'subclass:SRD 5.1:champion';
		c.build.abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
		const s = deriveSheet(c, await loadEdition('srd-2014'));

		expect(s.abilities.str.check.value).toBe(2); // ceil(3/2), not floor
		expect(s.abilities.dex.check.value).toBe(2);
		expect(s.abilities.con.check.value).toBe(2);
		expect(s.abilities.int.check.value).toBe(0); // an ability it does not name is untouched
		// …and it reaches the SKILLS of those abilities too, which is what "any Strength check" means
		expect(s.skills.athletics.value).toBe(2);
		expect(s.skills.athletics.prof).toBe('partial');
		expect(s.skills.arcana.value).toBe(0);
		// the trace credits the feature that actually did it
		expect(s.abilities.str.check.trace.map((t) => t.source)).toContain('Remarkable Athlete');
	});

	it('a fighter of another archetype still crits on 20 only', async () => {
		const c = charOf('SRD 5.2.1', '5.5e', 'fighter', 15);
		expect(deriveSheet(c, await loadEdition('srd-2024')).critThreshold.value).toBe(20);
	});
});

/*
 * Survivor's Heroic Rally is the shipped `on_event` hook: a turn-start heal that only exists while
 * the character is Bloodied and standing. Both halves are content — the trigger and the guard — so a
 * wiped token or a reworded guard fails HERE rather than in a fight.
 */
describe('shipped class feature · Survivor / Heroic Rally (on_event turn-start heal)', () => {
	const champion = (source: string, system: '5e' | '5.5e', hp: number): Character => {
		const c = charOf(source, system, 'fighter', 18);
		const [only] = c.build.classes;
		if (only) only.subclass = `subclass:${source}:champion`;
		c.build.abilities = { str: 10, dex: 10, con: 16, int: 10, wis: 10, cha: 10 };
		c.play.hp = { current: hp, max: 100, temp: 0 };
		return c;
	};
	const hook = async (system: '5e' | '5.5e', pack: string, source: string, hp: number) =>
		deriveSheet(champion(source, system, hp), await loadEdition(pack)).facts.onEvent;

	it('5.5e: bloodied and standing → a turn-start heal of 5 + CON mod', async () => {
		expect(await hook('5.5e', 'srd-2024', 'SRD 5.2.1', 20)).toContainEqual({
			event: 'turn_start',
			action: 'heal:8',
			source: 'Survivor',
		});
	});
	it('5e: the same feature, same shape — the 2014 wording says half HP, which IS bloodied', async () => {
		expect(await hook('5e', 'srd-2014', 'SRD 5.1', 20)).toContainEqual({
			event: 'turn_start',
			action: 'heal:8',
			source: 'Survivor',
		});
	});
	it('above half HP, or down at 0, the hook is not there at all — the guard, not the executor, decides', async () => {
		expect(await hook('5.5e', 'srd-2024', 'SRD 5.2.1', 90)).toEqual([]);
		expect(await hook('5.5e', 'srd-2024', 'SRD 5.2.1', 0)).toEqual([]);
	});
});

/*
 * Bardic Inspiration is BOTH a die (grant_roll) and a uses-POOL (grant_resource) — the pool was the
 * gap that blocked Superior Inspiration. Font of Inspiration re-grants the SAME max with a faster
 * recharge, which only lands because pushResource breaks an equal-max tie on recharge generosity.
 */
describe('shipped class feature · Bardic Inspiration pool + Font of Inspiration recharge', () => {
	const bard = (source: string, system: '5e' | '5.5e', level: number, cha: number) => {
		const c = charOf(source, system, 'bard', level);
		c.build.abilities.cha = cha;
		return c;
	};
	const pool = (s: ReturnType<typeof deriveSheet>) =>
		s.resources.find((r) => r.id === 'bardic_inspiration');

	for (const [system, source, dir] of [
		['5.5e', 'SRD 5.2.1', 'srd-2024'],
		['5e', 'SRD 5.1', 'srd-2014'],
	] as const) {
		it(`${system}: uses = CHA modifier, on a LONG rest before Font of Inspiration`, async () => {
			const s = deriveSheet(bard(source, system, 4, 16), await loadEdition(dir));
			expect(pool(s)?.max).toBe(3); // CHA 16 → +3
			expect(pool(s)?.recharge).toEqual({ trigger: 'long', amount: 'all' });
		});

		it(`${system}: minimum ONE use even with a negative CHA modifier`, async () => {
			const s = deriveSheet(bard(source, system, 4, 8), await loadEdition(dir));
			expect(pool(s)?.max).toBe(1); // RAW "minimum of once", not −1
		});

		it(`${system}: Font of Inspiration (level 5) flips the recharge to SHORT at the same max`, async () => {
			const s = deriveSheet(bard(source, system, 5, 16), await loadEdition(dir));
			expect(pool(s)?.max).toBe(3); // unchanged — the feature only changes recovery
			expect(pool(s)?.recharge).toEqual({ trigger: 'short', amount: 'all' });
		});
	}

	it('5.5e: Superior Inspiration (18) regains up to TWO on initiative', async () => {
		const s = deriveSheet(bard('SRD 5.2.1', '5.5e', 18, 16), await loadEdition('srd-2024'));
		expect(s.facts.initiativeRegain).toContainEqual({
			id: 'bardic_inspiration',
			upTo: 2,
			source: 'Superior Inspiration',
		});
	});

	it('5e: Superior Inspiration (20) regains up to ONE — "if you have none left, regain one"', async () => {
		const s = deriveSheet(bard('SRD 5.1', '5e', 20, 16), await loadEdition('srd-2014'));
		expect(s.facts.initiativeRegain).toContainEqual({
			id: 'bardic_inspiration',
			upTo: 1,
			source: 'Superior Inspiration',
		});
	});
});

describe('shipped feature rollables · grant_roll scaling dice (EFX-E4/ROLL)', () => {
	it('5.5e: Sneak Attack Nd6, Bardic Inspiration + Martial Arts dice scale by class level', async () => {
		const g = await loadEdition('srd-2024');
		expect(rollFormula(g, 'SRD 5.2.1', '5.5e', 'rogue', 6, 'sneak_attack')).toBe('3d6'); // ceil(6/2)
		expect(rollFormula(g, 'SRD 5.2.1', '5.5e', 'bard', 5, 'bardic_inspiration')).toBe('1d8');
		expect(rollFormula(g, 'SRD 5.2.1', '5.5e', 'monk', 11, 'martial_arts')).toBe('1d10'); // 2024: d6-start
	});

	it('5e: Martial Arts die starts a step lower than 2024 (d4 vs d6)', async () => {
		const g = await loadEdition('srd-2014');
		expect(rollFormula(g, 'SRD 5.1', '5e', 'rogue', 20, 'sneak_attack')).toBe('10d6');
		expect(rollFormula(g, 'SRD 5.1', '5e', 'monk', 1, 'martial_arts')).toBe('1d4'); // 2014: d4-start
		expect(rollFormula(g, 'SRD 5.1', '5e', 'monk', 11, 'martial_arts')).toBe('1d8');
	});
});

describe('shipped Monk resource + spend-options (piece 3)', () => {
	it.each([
		['srd-2024', 'SRD 5.2.1', '5.5e', 'focus'] as const,
		['srd-2014', 'SRD 5.1', '5e', 'ki'] as const,
	])(
		'%s: a monk 5 has %s points = level, with Flurry/Patient/Step options at cost 1',
		async (dir, source, system, resourceId) => {
			const g = await loadEdition(dir);
			const sheet = deriveSheet(charOf(source, system, 'monk', 5), g);
			expect(sheet.resources.find((r) => r.id === resourceId)?.max).toBe(5); // = monk level
			const opts = sheet.resourceOptions.filter((o) => o.resourceId === resourceId);
			expect(opts.map((o) => o.id).sort()).toEqual([
				'flurry_of_blows',
				'monk_stunning_strike',
				'patient_defense',
				'step_of_the_wind',
			]);
			expect(opts.every((o) => o.cost === 1)).toBe(true);
			// the three that take the Bonus Action; Stunning Strike rides the hit that triggers it
			expect(
				opts
					.filter((o) => o.actionType === 'bonus_action')
					.map((o) => o.id)
					.sort(),
			).toEqual(['flurry_of_blows', 'patient_defense', 'step_of_the_wind']);
			// UBUG-11: the option MAKES the two strikes through the ordinary attack path. A `note:` here
			// would be the shipped row describing what the app can do rather than doing it.
			expect(opts.find((o) => o.id === 'flurry_of_blows')?.action).toBe('attack:unarmed_strike:2');
		},
	);
});

describe('shipped 2024 Exhaustion ladder (EFX-EXH)', () => {
	it('scales the d20-test penalty (−2×level) and speed (−5×level) off play.exhaustion', async () => {
		const g = await loadEdition('srd-2024');
		const at = (level: number) => {
			const c = barbarian('SRD 5.2.1', '5.5e', 5);
			c.play.exhaustion = level;
			return deriveSheet(characterSchema.parse(c), g);
		};
		const base = at(0);
		const ex3 = at(3);
		// exhaustion 3 → −6 on every d20 test (a save here) and −15 ft speed (RAW 2024)
		expect(ex3.abilities.con.save.value).toBe(base.abilities.con.save.value - 6);
		expect(ex3.skills.athletics.value).toBe(base.skills.athletics.value - 6);
		expect(ex3.speed.value).toBe(base.speed.value - 15);
	});

	it('5e (SRD 5.1): cumulative ladder — L1 disadv on ability checks, L2 speed partial, L5 speed 0', async () => {
		const g = await loadEdition('srd-2014');
		const at = (level: number) => {
			const c = charOf('SRD 5.1', '5e', 'barbarian', 5);
			c.play.exhaustion = level;
			return deriveSheet(characterSchema.parse(c), g);
		};
		const base = at(0);
		// L1: disadvantage on ability checks → the passive form of a skill drops 5 (RAW ±5), speed intact
		expect(at(1).passives.athletics.value).toBe(base.passives.athletics.value - 5);
		expect(at(1).speed.value).toBe(base.speed.value); // halve is L2, not yet
		// L2: speed halved (30 → 15)
		expect(at(2).speed.value).toBe(Math.floor(base.speed.value / 2));
		// L5: speed reduced to 0 (set_override beats the L2 halve)
		expect(at(5).speed.value).toBe(0);
	});
});

describe('shipped feat effects (real content)', () => {
	it('2024 Alert adds the proficiency bonus to initiative', async () => {
		const g = await loadEdition('srd-2024');
		const sheetWith = (feats: string[]) => {
			const c = newCharacter('grog', 'Grog', '5.5e');
			c.build.classes = [classRow({ class: 'class:SRD 5.2.1:fighter', level: 5 })]; // PB +3 at level 5
			c.build.feats = feats;
			return deriveSheet(characterSchema.parse(c), g);
		};
		const base = sheetWith([]);
		const alert = sheetWith(['feat:SRD 5.2.1:alert']);
		expect(alert.initiative.value).toBe(base.initiative.value + 3); // + proficiency bonus
	});

	it('2024 Defense fighting style grants +1 AC only while wearing armor', async () => {
		const g = await loadEdition('srd-2024');
		const ac = (feats: string[], armored: boolean) => {
			const c = newCharacter('grog', 'Grog', '5.5e');
			c.build.classes = [classRow({ class: 'class:SRD 5.2.1:fighter', level: 1 })];
			c.build.feats = feats;
			if (armored)
				c.build.inventory = [
					inventoryRow({
						item: 'item:SRD 5.2.1:leather_armor',
						qty: 1,
						equipped: true,
						attuned: false,
					}),
				];
			return deriveSheet(characterSchema.parse(c), g).ac;
		};
		const withDef = ac(['feat:SRD 5.2.1:defense'], true);
		const noDef = ac([], true);
		expect(withDef.value).toBe(noDef.value + 1); // +1 AC while armored
		expect(withDef.trace.some((t) => t.note === 'flat_bonus:ac+1')).toBe(true);
		// unarmored → the armor_type guard is false → no bonus
		const unarmored = ac(['feat:SRD 5.2.1:defense'], false);
		expect(unarmored.trace.some((t) => t.note === 'flat_bonus:ac+1')).toBe(false);
	});

	it('2024 half-feats carry their ability_choice (Grappler STR/DEX, Epic Boons any)', async () => {
		const g = await loadEdition('srd-2024');
		const choiceOf = (id: string) => {
			const row = g.get(`feat:SRD 5.2.1:${id}`);
			return row?.type === 'feat' ? halfFeatAbilities(row.data.ability_choice) : null;
		};
		expect(choiceOf('grappler')).toEqual(['str', 'dex']);
		expect(choiceOf('boon_of_combat_prowess')).toEqual(['str', 'dex', 'con', 'int', 'wis', 'cha']);
		expect(choiceOf('alert')).toEqual([]); // not a half-feat
	});

	it('§C: Skilled carries skill_choice=3 (the choice-grant count); other feats have none', async () => {
		const g = await loadEdition('srd-2024');
		const skillChoiceOf = (id: string) => {
			const row = g.get(`feat:SRD 5.2.1:${id}`);
			return row?.type === 'feat' ? row.data.skill_choice : null;
		};
		expect(skillChoiceOf('skilled')).toBe(3);
		expect(skillChoiceOf('alert')).toBeUndefined();
		// SRD 5.2.1 Skilled: "any combination of three skills or tools of your choice"
		const skilled = g.get('feat:SRD 5.2.1:skilled');
		expect(skilled?.type === 'feat' ? skilled.data.skill_choice_kinds : null).toBe('skill,tool');
	});

	it('§B: Great Weapon Fighting encodes a two-handed/versatile-melee damage floor (min_die 3)', async () => {
		const g = await loadEdition('srd-2024');
		const row = g.get('feat:SRD 5.2.1:great_weapon_fighting');
		const tokens = row?.type === 'feat' ? row.data.effects : [];
		// "treat any 1 or 2 as a 3" = min_die floor 3; the OR (two-handed OR versatile) = two AND-scoped
		// tokens (min_die takes the max of whichever matches). Both require melee.
		expect(tokens).toContain('min_die:damage:two_handed,melee:3');
		expect(tokens).toContain('min_die:damage:versatile,melee:3');
	});
});

describe('N4a · shipped expertise_slots grants (real content)', () => {
	const budgetAt =
		(g: ContentGraph, source: string, system: '5e' | '5.5e') => (classId: string, level: number) =>
			expertiseBudget(
				[{ classId: `class:${source}:${classId}`, subclassId: null, level }],
				g,
				system,
			);

	it('2024: Rogue 2@L1 +2@L6, Bard 2@L2 +2@L9, Ranger 1@L2 +2@L9', async () => {
		const b = budgetAt(await loadEdition('srd-2024'), 'SRD 5.2.1', '5.5e');
		expect(b('rogue', 1)).toBe(2);
		expect(b('rogue', 5)).toBe(2);
		expect(b('rogue', 6)).toBe(4);
		expect(b('bard', 2)).toBe(2);
		expect(b('bard', 9)).toBe(4);
		expect(b('ranger', 1)).toBe(0);
		expect(b('ranger', 8)).toBe(1);
		expect(b('ranger', 9)).toBe(3);
	});
	it('2014: Rogue 2@L1 +2@L6, Bard 2@L3 +2@L10 (no Ranger expertise)', async () => {
		const b = budgetAt(await loadEdition('srd-2014'), 'SRD 5.1', '5e');
		expect(b('rogue', 1)).toBe(2);
		expect(b('rogue', 6)).toBe(4);
		expect(b('bard', 3)).toBe(2);
		expect(b('bard', 10)).toBe(4);
		expect(b('ranger', 20)).toBe(0);
	});
	it('a multiclass sums each class independently (Rogue 6 / Bard 10 → 4 + 4 = 8)', async () => {
		const g = await loadEdition('srd-2024');
		const budget = expertiseBudget(
			[
				{ classId: 'class:SRD 5.2.1:rogue', subclassId: null, level: 6 },
				{ classId: 'class:SRD 5.2.1:bard', subclassId: null, level: 10 },
			],
			g,
			'5.5e',
		);
		expect(budget).toBe(8); // Rogue L6 (2+2) + Bard 2024 L10 (2+2)
	});
});

describe('shipped Extra Attack · the Attack action makes more than one (EXTRA-ATTACK)', () => {
	it('srd-2024: the ladder is three rows, and each RAISES the count', async () => {
		const g = await loadEdition('srd-2024');
		const fighter = (level: number) => attacksOf(g, 'SRD 5.2.1', '5.5e', 'fighter', level);
		expect([fighter(4), fighter(5), fighter(10), fighter(11), fighter(19), fighter(20)]).toEqual([
			1, 2, 2, 3, 3, 4,
		]);
	});

	it('srd-2014: the fighter carries its whole ladder in one row', async () => {
		const g = await loadEdition('srd-2014');
		const fighter = (level: number) => attacksOf(g, 'SRD 5.1', '5e', 'fighter', level);
		expect([fighter(4), fighter(5), fighter(11), fighter(20)]).toEqual([1, 2, 3, 4]);
	});

	it.each([
		['srd-2024', 'SRD 5.2.1', '5.5e', ['barbarian', 'fighter', 'monk', 'paladin', 'ranger']],
		['srd-2014', 'SRD 5.1', '5e', ['barbarian', 'fighter', 'monk', 'paladin', 'ranger']],
	] as const)(
		'%s: every class that grants it at 5 gets two attacks',
		async (dir, src, sys, ids) => {
			const g = await loadEdition(dir);
			for (const id of ids) expect([id, attacksOf(g, src, sys, id, 5)]).toEqual([id, 2]);
		},
	);

	it('does NOT stack across classes — a fighter 5 / barbarian 5 still attacks twice', async () => {
		const g = await loadEdition('srd-2024');
		const c = newCharacter('grog', 'Grog', '5.5e');
		c.build.classes = [
			classRow({ class: 'class:SRD 5.2.1:fighter', level: 5 }),
			classRow({ class: 'class:SRD 5.2.1:barbarian', level: 5 }),
		];
		expect(deriveSheet(characterSchema.parse(c), g).attacksPerAction.value).toBe(2);
	});

	it('a class that never grants it stays at one', async () => {
		const g = await loadEdition('srd-2024');
		expect(attacksOf(g, 'SRD 5.2.1', '5.5e', 'wizard', 20)).toBe(1);
	});
});

describe("shipped 2014 casting counts · read off that edition's own class tables", () => {
	// The numbers come from the SRD 5.1 class tables, so they are asserted LITERALLY here: this is
	// the failure class that passes every other gate — a parser that slips one column produces a
	// plausible ladder, and nothing but a per-class assert against the book catches it.
	const capsOf = async (classId: string, level: number) => {
		const sheet = deriveSheet(
			charOf('SRD 5.1', '5e', classId, level),
			await loadEdition('srd-2014'),
		);
		const c = sheet.spellcasting.classes[0];
		return { cantrips: c?.cantripCap, prepared: c?.preparedCap };
	};

	it('a bard reads its own table, not zero and not a formula', async () => {
		expect(await capsOf('bard', 1)).toEqual({ cantrips: 2, prepared: 4 });
		expect(await capsOf('bard', 10)).toEqual({ cantrips: 4, prepared: 14 });
		expect(await capsOf('bard', 20)).toEqual({ cantrips: 4, prepared: 22 });
	});

	it('the other known-casters carry both counts', async () => {
		expect(await capsOf('sorcerer', 1)).toEqual({ cantrips: 4, prepared: 2 });
		expect(await capsOf('sorcerer', 20)).toEqual({ cantrips: 6, prepared: 15 });
		expect(await capsOf('warlock', 1)).toEqual({ cantrips: 2, prepared: 2 });
		expect(await capsOf('warlock', 20)).toEqual({ cantrips: 4, prepared: 15 });
		// a ranger has no cantrips at all, and no spells until level 2
		expect((await capsOf('ranger', 5)).cantrips).toBe(0);
		expect((await capsOf('ranger', 5)).prepared).toBe(4);
	});

	it('a prepared caster takes its cantrips from the table and its prepared count from the formula', async () => {
		// 2014 has no "prepared spells" column — that is a 2024 invention — so the formula still owns
		// the second half, and only the cantrip cap changes here.
		expect((await capsOf('cleric', 1)).cantrips).toBe(3);
		expect((await capsOf('cleric', 10)).cantrips).toBe(5);
		expect((await capsOf('druid', 1)).cantrips).toBe(2);
		expect((await capsOf('wizard', 1)).cantrips).toBe(3);
		expect((await capsOf('wizard', 20)).cantrips).toBe(5);
	});
});

describe('shipped proficiency grants · PROF-GRANT', () => {
	/** A single-class character of that level, with the species/subrace refs a species grant needs. */
	const sheetOf = async (
		dir: string,
		src: string,
		sys: '5e' | '5.5e',
		classId: string,
		level: number,
	) => deriveSheet(charOf(src, sys, classId, level), await loadEdition(dir));

	it.each([
		['srd-2014', 'SRD 5.1', '5e' as const, 'monk_diamond_soul'],
		['srd-2024', 'SRD 5.2.1', '5.5e' as const, 'monk_disciplined_survivor'],
	])(
		'%s: a level-14 monk is proficient with EVERY save (%s) via %s',
		async (dir, src, sys, feature) => {
			// named, so the assert below cannot be satisfied by some OTHER row growing the same token
			const row = (await loadEdition(dir)).list('class_feature').find((f) => f.id === feature);
			expect(row?.data.effects).toContain('grant_proficiency:saves');
			const before = await sheetOf(dir, src, sys, 'monk', 13);
			const after = await sheetOf(dir, src, sys, 'monk', 14);
			// the monk's own two (str/dex) are proficient at 1 — the point is the other four turning on
			expect(ABILITIES.filter((a) => before.abilities[a].saveProficient)).toEqual(['str', 'dex']);
			expect(ABILITIES.every((a) => after.abilities[a].saveProficient)).toBe(true);
		},
	);

	it('2014 Slippery Mind grants Wisdom saves; 2024 grants Wisdom AND Charisma', async () => {
		const s14 = await sheetOf('srd-2014', 'SRD 5.1', '5e', 'rogue', 15);
		expect(s14.abilities.wis.saveProficient).toBe(true);
		expect(s14.abilities.cha.saveProficient).toBe(false);
		const s24 = await sheetOf('srd-2024', 'SRD 5.2.1', '5.5e', 'rogue', 15);
		expect(s24.abilities.wis.saveProficient).toBe(true);
		expect(s24.abilities.cha.saveProficient).toBe(true);
	});

	it('2014 Life Domain grants heavy armour, so plate stops blocking a cleric from casting', async () => {
		const g = await loadEdition('srd-2014');
		const cleric = (subclass?: string) => {
			const c = newCharacter('pike', 'Pike', '5e');
			c.build.classes = [
				classRow({ class: 'class:SRD 5.1:cleric', level: 1, ...(subclass ? { subclass } : {}) }),
			];
			c.build.inventory = [
				inventoryRow({ item: 'item:SRD 5.1:plate', qty: 1, equipped: true, attuned: false }),
			];
			return deriveSheet(characterSchema.parse(c), g).spellcasting.armorBlock;
		};
		// non-vacuous: the same plate on a domainless cleric still blocks (cleric = light/medium)
		expect(cleric()?.category).toBe('heavy');
		expect(cleric('subclass:SRD 5.1:lifedomain')).toBeUndefined();
	});

	it('2014 Dwarven Combat Training makes a warhammer proficient for any class', async () => {
		const g = await loadEdition('srd-2014');
		const notesFor = (speciesId: string) => {
			const c = newCharacter('grog', 'Grog', '5e');
			c.build.classes = [classRow({ class: 'class:SRD 5.1:wizard', level: 1 })]; // no martial weapons
			c.build.species = `species:SRD 5.1:${speciesId}`;
			c.build.inventory = [
				inventoryRow({ item: 'item:SRD 5.1:warhammer', qty: 1, equipped: true, attuned: false }),
			];
			const parsed = characterSchema.parse(c);
			const warhammer = computeAttacks(parsed, deriveSheet(parsed, g), g).find(
				(a) => a.name === 'Warhammer',
			);
			return attackNotes(warhammer!);
		};
		expect(notesFor('human')).toContain('Not proficient'); // non-vacuous: the weapon IS gated
		expect(notesFor('dwarf')).not.toContain('Not proficient');
	});

	it.each([
		['srd-2014', 'SRD 5.1', '5e' as const],
		['srd-2024', 'SRD 5.2.1', '5.5e' as const],
	])(
		'%s: Jack of All Trades halves your proficiency onto every skill you lack',
		async (dir, src, sys) => {
			const g = await loadEdition(dir);
			const bard = (level: number) => deriveSheet(charOf(src, sys, 'bard', level), g);
			const before = bard(1);
			const after = bard(2); // Jack of All Trades arrives at 2 in both editions
			// a skill the bard has no proficiency in: none at 1, half at 2
			expect([before.skills.arcana.prof, after.skills.arcana.prof]).toEqual(['none', 'partial']);
			// PB is +2 at these levels, so half is +1 on the check — and the trace names the feature
			expect(after.skills.arcana.value - before.skills.arcana.value).toBe(1);
			expect(after.skills.arcana.trace.some((t) => t.source === 'Jack of All Trades')).toBe(true);
			// and RAW's "that doesn't already include your proficiency bonus" is the ladder's MAX, not a
			// second rule: a skill the player picked stays proficient rather than being dragged to half
			const picked = newCharacter('scanlan', 'Scanlan', sys);
			picked.build.classes = [classRow({ class: `class:${src}:bard`, level: 2 })];
			picked.build.skills = ['athletics'];
			const sheet = deriveSheet(characterSchema.parse(picked), g);
			expect([sheet.skills.athletics.prof, sheet.skills.arcana.prof]).toEqual([
				'proficient',
				'partial',
			]);
		},
	);

	it('2014 Keen Senses and Menacing put the skill on the sheet', async () => {
		const g = await loadEdition('srd-2014');
		const of = (speciesId: string, skill: 'perception' | 'intimidation') => {
			const c = newCharacter('vax', 'Vax', '5e');
			c.build.classes = [classRow({ class: 'class:SRD 5.1:wizard', level: 1 })];
			c.build.species = `species:SRD 5.1:${speciesId}`;
			return deriveSheet(characterSchema.parse(c), g).skills[skill].prof;
		};
		expect(of('elf', 'perception')).toBe('proficient');
		expect(of('half_orc', 'intimidation')).toBe('proficient');
	});
});

describe('shipped species options · the 2024 in-species choices', () => {
	/** A character of that species with that option chosen. */
	const sheetOf = async (speciesId: string, optionId: string) => {
		const graph = await loadPacks('srd-2024');
		const c = newCharacter('kaz', 'Kaz', '5.5e');
		c.build.classes = [classRow({ class: 'class:SRD 5.2.1:fighter', level: 1 })];
		c.build.species = `species:SRD 5.2.1:${speciesId}`;
		c.build.speciesOption = `species_option:SRD 5.2.1:${optionId}`;
		return deriveSheet(characterSchema.parse(c), graph);
	};

	it('a draconic ancestry resists the damage type its own table column names', async () => {
		expect((await sheetOf('dragonborn', 'dragonborn_silver')).damageSensitivities.resist).toContain(
			'cold',
		);
		expect((await sheetOf('dragonborn', 'dragonborn_green')).damageSensitivities.resist).toContain(
			'poison',
		);
		// non-vacuous: a different ancestry does NOT bring the other one along
		expect(
			(await sheetOf('dragonborn', 'dragonborn_green')).damageSensitivities.resist,
		).not.toContain('cold');
	});

	it('a Giant Ancestry benefit is a pool of Proficiency-Bonus uses, back on a long rest', async () => {
		const sheet = await sheetOf('goliath', 'goliath_stones_endurance');
		expect(sheet.resources.find((r) => r.id === 'goliath_stones_endurance')).toMatchObject({
			max: 2, // PB at level 1
			recharge: { trigger: 'long' },
		});
	});

	it('every shipped species option that names a mechanic carries a KNOWN token', async () => {
		const graph = await loadPacks('srd-2024');
		for (const row of graph.list('species_option'))
			for (const raw of row.data.effects ?? [])
				expect(parseToken(splitGuard(raw).token).kind, `${row.id}: "${raw}"`).not.toBe('unknown');
	});
});

describe('shipped Reliable Talent · a rogue stops rolling under 10 where it counts', () => {
	it.each([
		['srd-2014', 'SRD 5.1', '5e' as const],
		['srd-2024', 'SRD 5.2.1', '5.5e' as const],
	])('%s: the floor applies to a proficient check and to no other', async (dir, src, sys) => {
		const graph = await loadEdition(dir);
		const c = newCharacter('vax', 'Vax', sys);
		c.build.classes = [classRow({ class: `class:${src}:rogue`, level: 11 })];
		c.build.skills = ['stealth'];
		const sheet = deriveSheet(characterSchema.parse(c), graph);
		// the scope the roll site passes is "this check adds your proficiency bonus"
		const floorOn = (skill: string, prof: boolean) =>
			rollEffectsFor(sheet.facts, `skill.${skill}`, new Set(prof ? ['proficient'] : [])).minDie;
		expect(floorOn('stealth', true)).toBe(10);
		expect(floorOn('arcana', false)).toBeUndefined(); // untrained — RAW gives it nothing
		// and it is the ROGUE's, not everyone's
		const bard = newCharacter('scanlan', 'Scanlan', sys);
		bard.build.classes = [classRow({ class: `class:${src}:bard`, level: 11 })];
		bard.build.skills = ['stealth'];
		const bardSheet = deriveSheet(characterSchema.parse(bard), graph);
		expect(
			rollEffectsFor(bardSheet.facts, 'skill.stealth', new Set(['proficient'])).minDie,
		).toBeUndefined();
	});
});

describe('the effect vocabulary has consumers · a kind built and never used is a mechanism nobody sees', () => {
	/** Kinds with no shipped row, and the reason each is legitimately empty. Three times this cycle a
	 *  kind was built, documented with a named example, and shipped with nothing using it — the suite
	 *  stayed green and the player saw nothing. Pinning the set turns that from a lucky find into a
	 *  failing test: gaining a user is a deliberate edit here, and LOSING the last one fails loudly. */
	const EXPECTED_WITHOUT_USERS = {
		// L3 handler references are user-authored by definition — the SRD will never carry one
		plugin: 'user-authored by definition',
		// RAW almost never auto-SUCCEEDS; its mirror `auto_fail` has 16 users, all conditions
		auto_succeed: 'RAW forces failure, not success',
	};

	it('every other kind in the vocabulary has at least one shipped row', async () => {
		const used = new Set<string>();
		for (const dir of ['srd-2014', 'srd-2024']) {
			const graph = await loadPacks(dir);
			for (const row of graph.rows)
				for (const raw of (row.data as { effects?: string[] }).effects ?? [])
					used.add(parseToken(splitGuard(raw).token).kind);
		}
		const unused = Object.values(EFFECT_KIND)
			.filter((k) => !used.has(k))
			.sort();
		expect(unused).toEqual(Object.keys(EXPECTED_WITHOUT_USERS).sort());
	});

	/** The same failure one level down: the KIND is consumed but the TARGET is not, so the token
	 *  parses, folds onto nothing, and only content-health mentions it — at runtime, to a user who
	 *  did not write the row. B13 already answers the question; nothing asked it of OUR data. */
	it('every shipped token names a target the sheet consumes', async () => {
		const unconsumed: string[] = [];
		for (const dir of ['srd-2014', 'srd-2024']) {
			const graph = await loadPacks(dir);
			for (const row of graph.rows)
				for (const raw of (row.data as { effects?: string[] }).effects ?? []) {
					const parsed = parseToken(splitGuard(raw).token);
					if (parsed.target === undefined) continue;
					if (!isEffectTargetSupported(parsed.kind, parsed.target).supported)
						unconsumed.push(`${dir} ${row.id}: ${raw}`);
				}
		}
		expect(unconsumed).toEqual([]);
	});
});

describe('shipped Unarmored Movement · a monk walks at the speed its own table prints', () => {
	/** The ladder is on the Monk table, not in the feature's sentence — which is why the row shipped
	 *  with no token and every monk from 2 to 20 read 30 ft. Both editions print the same steps. */
	const UNARMORED_MOVEMENT: readonly (readonly [level: number, bonus: number])[] = [
		[1, 0], // the feature starts at 2 — level 1 gets nothing
		[2, 10],
		[5, 10],
		[6, 15],
		[10, 20],
		[14, 25],
		[18, 30],
		[20, 30],
	];

	it.each([
		['srd-2014', 'SRD 5.1', '5e'],
		['srd-2024', 'SRD 5.2.1', '5.5e'],
	] as const)(
		'%s: the bonus steps 2→10, 6→15, 10→20, 14→25, 18→30',
		async (pack, source, system) => {
			const g = await loadEdition(pack);
			const speedAt = (level: number) =>
				deriveSheet(charOf(source, system, 'monk', level), g).speed.value;
			const base = speedAt(1);
			for (const [level, bonus] of UNARMORED_MOVEMENT)
				expect(speedAt(level), `monk ${level}`).toBe(base + bonus);
		},
	);
});

/*
 * SRD 5.2.1 ▸ Warlock ▸ Witch Sight: "You have Truesight with a range of 30 feet." ▸ Gift of the
 * Depths: "you gain a Swim Speed equal to your Speed. You can also cast Water Breathing once without
 * expending a spell slot. You regain the ability to cast it in this way again when you finish a Long
 * Rest."
 */
describe('2024 invocations that put a number on the sheet', () => {
	it('Witch Sight grants Truesight 30 ft; Gift of the Depths a Swim Speed and one long-rest cast', async () => {
		const g = await loadEdition('srd-2024');
		const c = charOf('SRD 5.2.1', '5.5e', 'warlock', 15);
		const bare = deriveSheet(c, g);
		expect(bare.senses.truesight).toBeUndefined();
		c.build.options = { warlock_eldritch_invocations: ['witch_sight', 'gift_of_the_depths'] };
		const sheet = deriveSheet(c, g);
		expect(sheet.senses.truesight?.value).toBe(30);
		expect(sheet.swimSpeed?.value).toBe(sheet.speed.value);
		const pool = sheet.resources.find((r) => r.id === 'gift_of_the_depths');
		expect(pool?.max).toBe(1);
		expect(pool?.recharge).toMatchObject({ trigger: 'long' });
	});
});

/*
 * SRD 5.2.1 ▸ Cleric ▸ Divine Order: "Protector. … you gain proficiency with Martial weapons and
 * training with Heavy armor." "Thaumaturge. … a bonus to your Intelligence (Arcana or Religion)
 * checks. The bonus equals your Wisdom modifier (minimum of +1)." ▸ Blessed Strikes: "Divine
 * Strike. … an extra 1d8 Necrotic or Radiant damage", and Improved Blessed Strikes: "increases to
 * 2d8". Druid ▸ Primal Order is the same two shapes.
 */
describe('2024 choices of two: Divine Order, Primal Order, Blessed Strikes', () => {
	const held = (c: Character, feature: string, option: string) => {
		c.build.options = { ...c.build.options, [feature]: [option] };
		return c;
	};
	const withPlate = (c: Character) => {
		c.build.inventory = [
			inventoryRow({ item: 'item:SRD 5.2.1:plate_armor', qty: 1, equipped: true, attuned: false }),
		];
		return c;
	};

	it('Protector lets a cleric cast in Heavy armor; Warden gives a druid Medium armor', async () => {
		const g = await loadEdition('srd-2024');
		const cleric = withPlate(charOf('SRD 5.2.1', '5.5e', 'cleric', 1));
		expect(deriveSheet(cleric, g).spellcasting.armorBlock).toBeDefined();
		held(cleric, 'cleric_divine_order', 'protector');
		expect(deriveSheet(cleric, g).spellcasting.armorBlock).toBeUndefined();
		const warden = held(charOf('SRD 5.2.1', '5.5e', 'druid', 1), 'druid_primal_order', 'warden');
		expect(deriveSheet(warden, g).deriveIssues).toEqual([]);
	});

	it('Thaumaturge and Magician add the Wisdom modifier, at least +1, to two Intelligence skills', async () => {
		const g = await loadEdition('srd-2024');
		const cleric = charOf('SRD 5.2.1', '5.5e', 'cleric', 1);
		cleric.build.abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 };
		const before = deriveSheet(cleric, g).skills;
		const after = deriveSheet(held(cleric, 'cleric_divine_order', 'thaumaturge'), g).skills;
		expect((after.arcana?.value ?? 0) - (before.arcana?.value ?? 0)).toBe(3);
		expect((after.religion?.value ?? 0) - (before.religion?.value ?? 0)).toBe(3);
		expect(after.history?.value).toBe(before.history?.value);

		const druid = charOf('SRD 5.2.1', '5.5e', 'druid', 1);
		druid.build.abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 8, cha: 10 };
		const plain = deriveSheet(druid, g).skills;
		const magician = deriveSheet(held(druid, 'druid_primal_order', 'magician'), g).skills;
		expect((magician.nature?.value ?? 0) - (plain.nature?.value ?? 0)).toBe(1);
	});

	// "You know one extra cantrip from the Cleric spell list." / "… from the Druid spell list."
	it('Thaumaturge and Magician each know one cantrip more than the class table', async () => {
		const g = await loadEdition('srd-2024');
		const cantripCap = (c: Character) => deriveSheet(c, g).spellcasting.classes[0]?.cantripCap;
		const cleric = charOf('SRD 5.2.1', '5.5e', 'cleric', 1);
		expect(cantripCap(cleric)).toBe(3);
		expect(cantripCap(held(cleric, 'cleric_divine_order', 'thaumaturge'))).toBe(4);
		expect(cantripCap(held(cleric, 'cleric_divine_order', 'protector'))).toBe(3);
		const druid = charOf('SRD 5.2.1', '5.5e', 'druid', 1);
		expect(cantripCap(druid)).toBe(2);
		expect(cantripCap(held(druid, 'druid_primal_order', 'magician'))).toBe(3);
	});

	it('Divine Strike rolls 1d8 from cleric level 7 and 2d8 from 14', async () => {
		const g = await loadEdition('srd-2024');
		const strikeAt = (level: number) =>
			deriveSheet(
				held(
					charOf('SRD 5.2.1', '5.5e', 'cleric', level),
					'cleric_blessed_strikes',
					'divine_strike',
				),
				g,
			).facts.rolls.find((r) => r.id === 'divine_strike')?.formula;
		expect(strikeAt(7)).toBe('1d8');
		expect(strikeAt(14)).toBe('2d8');
	});
});

/*
 * SRD 5.1 ▸ Draconic Bloodline ▸ Draconic Resilience, a 1st-level feature: "your hit point maximum
 * increases by 1 and increases by 1 again whenever you gain a level in this class … When you aren't
 * wearing armor, your AC equals 13 + your Dexterity modifier." SRD 5.2.1 ▸ Draconic Sorcery ▸
 * Draconic Resilience, at level 3: "Your Hit Point maximum increases by 3, and it increases by 1
 * whenever you gain another Sorcerer level … your base Armor Class equals 10 plus your Dexterity and
 * Charisma modifiers."
 */
describe.each([
	{
		pack: 'srd-2014',
		source: 'SRD 5.1',
		system: '5e',
		subclass: 'draconicbloodline',
		from: 1,
		ac: 15,
	},
	{
		pack: 'srd-2024',
		source: 'SRD 5.2.1',
		system: '5.5e',
		subclass: 'draconic_sorcery',
		from: 3,
		ac: 15,
	},
] as const)('Draconic Resilience · $system', ({ pack, source, system, subclass, from, ac }) => {
	const sorcerer = (level: number, withSubclass: boolean) => {
		const c = newCharacter('ash', 'Ash', system);
		c.build.classes = [
			classRow({
				class: `class:${source}:sorcerer`,
				level,
				...(withSubclass ? { subclass: `subclass:${source}:${subclass}` } : {}),
			}),
		];
		c.build.abilities = { str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 16 };
		return characterSchema.parse(c);
	};

	it('raises hit points by the sorcerer level from the level it is gained, and sets the unarmored AC', async () => {
		const g = await loadEdition(pack);
		for (const level of [from, 6, 20]) {
			const plain = deriveSheet(sorcerer(level, false), g);
			const scaled = deriveSheet(sorcerer(level, true), g);
			expect(scaled.maxHp.value - plain.maxHp.value, `level ${level}`).toBe(level);
			expect(scaled.ac.value, `level ${level}`).toBe(ac);
		}
	});
});

/*
 * SRD 5.1 ▸ Hill Dwarf ▸ Dwarven Toughness: "Your hit point maximum increases by 1, and it increases
 * by 1 every time you gain a level." SRD 5.2.1 ▸ Dwarf ▸ Dwarven Toughness: "Your Hit Point maximum
 * increases by 1, and it increases by 1 again whenever you gain a level."
 */
describe('Dwarven Toughness adds a hit point per character level', () => {
	const fighter = (source: string, system: '5e' | '5.5e', level: number) => {
		const c = newCharacter('thora', 'Thora', system);
		c.build.classes = [classRow({ class: `class:${source}:fighter`, level })];
		return c;
	};
	it('2014: the Hill Dwarf subrace has it, the dwarf before a subrace does not', async () => {
		const g = await loadEdition('srd-2014');
		for (const level of [1, 7]) {
			const hill = fighter('SRD 5.1', '5e', level);
			hill.build.species = 'species:SRD 5.1:dwarf';
			hill.build.speciesOption = 'species_option:SRD 5.1:hill_dwarf';
			const plain = fighter('SRD 5.1', '5e', level);
			plain.build.species = 'species:SRD 5.1:dwarf';
			const hp = (c: Character) => deriveSheet(characterSchema.parse(c), g).maxHp.value;
			expect(hp(hill) - hp(plain), `level ${level}`).toBe(level);
		}
	});
	it('2024: every dwarf has it', async () => {
		const g = await loadEdition('srd-2024');
		for (const level of [1, 7]) {
			const dwarf = fighter('SRD 5.2.1', '5.5e', level);
			dwarf.build.species = 'species:SRD 5.2.1:dwarf';
			const human = fighter('SRD 5.2.1', '5.5e', level);
			human.build.species = 'species:SRD 5.2.1:human';
			const hp = (c: Character) => deriveSheet(characterSchema.parse(c), g).maxHp.value;
			expect(hp(dwarf) - hp(human), `level ${level}`).toBe(level);
		}
	});
});

/*
 * SRD 5.1 ▸ Paladin ▸ Aura of Protection: "Starting at 6th level, whenever you … must make a saving
 * throw, the creature gains a bonus to the saving throw equal to your Charisma modifier (with a
 * minimum bonus of +1). You must be conscious to grant this bonus." SRD 5.2.1: "The aura is inactive
 * while you have the Incapacitated condition. You and your allies in the aura gain a bonus to saving
 * throws equal to your Charisma modifier (minimum bonus of +1)."
 */
describe.each([
	{ pack: 'srd-2014', source: 'SRD 5.1', system: '5e', off: 'unconscious' },
	{ pack: 'srd-2024', source: 'SRD 5.2.1', system: '5.5e', off: 'stunned' },
] as const)('Aura of Protection · $system', ({ pack, source, system, off }) => {
	const paladin = (level: number, cha: number) => {
		const c = newCharacter('ser', 'Ser', system);
		c.build.classes = [classRow({ class: `class:${source}:paladin`, level })];
		c.build.abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha };
		return characterSchema.parse(c);
	};
	const wisSave = (c: Character, g: ContentGraph) => deriveSheet(c, g).abilities.wis.save.value;

	it('adds the Charisma modifier, at least +1, to every save from level 6, and not while out', async () => {
		const g = await loadEdition(pack);
		expect(wisSave(paladin(6, 16), g) - wisSave(paladin(5, 16), g)).toBe(3);
		expect(wisSave(paladin(6, 8), g) - wisSave(paladin(5, 8), g)).toBe(1);
		const out = paladin(6, 16);
		out.play.effects = [
			{ iid: 'o', label: off, effects: [`apply_condition:${off}`], positive: false },
		];
		expect(wisSave(out, g)).toBe(wisSave(paladin(5, 16), g));
	});
});

// SRD 5.1 ▸ Tiefling ▸ Hellish Resistance: "You have resistance to fire damage."
describe('2014 Hellish Resistance', () => {
	it('a tiefling resists fire, and a human does not', async () => {
		const g = await loadEdition('srd-2014');
		const resists = (speciesId: string) => {
			const c = newCharacter('mal', 'Mal', '5e');
			c.build.classes = [classRow({ class: 'class:SRD 5.1:wizard', level: 1 })];
			c.build.species = `species:SRD 5.1:${speciesId}`;
			return deriveSheet(characterSchema.parse(c), g).damageSensitivities.resist;
		};
		expect(resists('tiefling')).toContain('fire');
		expect(resists('human')).not.toContain('fire');
	});
});

/*
 * The pools the class features state in prose, each typed from its own sentence or table column:
 * Lay on Hands ("your paladin level × 5"), Channel Divinity (SRD 5.1: 1, 2 at 6th, 3 at 18th;
 * SRD 5.2.1's columns: cleric 2/3/4 at 2/6/18, paladin 2/3 at 3/11, one back on a Short Rest),
 * Sorcery Points (the column is the sorcerer level from 2nd), Indomitable (1, 2 at 13th, 3 at 17th),
 * and the once-a-long-rest Arcane Recovery and Natural Recovery.
 */
describe.each([
	{
		pack: 'srd-2014',
		source: 'SRD 5.1',
		system: '5e',
		land: 'circleoftheland',
		cd: [
			[2, 1],
			[6, 2],
			[18, 3],
		],
		recovery: 2,
	},
	{
		pack: 'srd-2024',
		source: 'SRD 5.2.1',
		system: '5.5e',
		land: 'circle_of_the_land',
		cd: [
			[2, 2],
			[6, 3],
			[18, 4],
		],
		recovery: 6,
	},
] as const)('class pools · $system', ({ pack, source, system, land, cd, recovery }) => {
	const pool = (
		g: ContentGraph,
		classes: { id: string; level: number; subclass?: string }[],
		id: string,
	) => {
		const c = newCharacter('p', 'P', system);
		c.build.classes = classes.map((k) =>
			classRow({
				class: `class:${source}:${k.id}`,
				level: k.level,
				...(k.subclass ? { subclass: `subclass:${source}:${k.subclass}` } : {}),
			}),
		);
		return deriveSheet(characterSchema.parse(c), g).resources.find((r) => r.id === id);
	};

	it('Lay on Hands is five times the paladin level, and Sorcery Points the sorcerer level', async () => {
		const g = await loadEdition(pack);
		expect(pool(g, [{ id: 'paladin', level: 1 }], 'lay_on_hands')?.max).toBe(5);
		expect(pool(g, [{ id: 'paladin', level: 20 }], 'lay_on_hands')?.max).toBe(100);
		expect(pool(g, [{ id: 'sorcerer', level: 1 }], 'sorcery_points')).toBeUndefined();
		expect(pool(g, [{ id: 'sorcerer', level: 2 }], 'sorcery_points')?.max).toBe(2);
		expect(pool(g, [{ id: 'sorcerer', level: 20 }], 'sorcery_points')?.max).toBe(20);
		expect(pool(g, [{ id: 'sorcerer', level: 2 }], 'sorcery_points')?.name).toBe('Sorcery Points');
	});

	it('Channel Divinity follows the cleric table', async () => {
		const g = await loadEdition(pack);
		for (const [level, uses] of cd)
			expect(pool(g, [{ id: 'cleric', level }], 'channel_divinity')?.max, `level ${level}`).toBe(
				uses,
			);
	});

	it('Indomitable is 1, 2 at 13th and 3 at 17th; the recoveries once a long rest', async () => {
		const g = await loadEdition(pack);
		for (const [level, uses] of [
			[9, 1],
			[13, 2],
			[17, 3],
		] as const)
			expect(pool(g, [{ id: 'fighter', level }], 'indomitable')?.max, `level ${level}`).toBe(uses);
		expect(pool(g, [{ id: 'wizard', level: 1 }], 'arcane_recovery')?.max).toBe(1);
		expect(
			pool(g, [{ id: 'druid', level: recovery, subclass: land }], 'natural_recovery')?.max,
		).toBe(1);
	});
});

// SRD 5.1 ▸ Multiclassing ▸ Channel Divinity: "if you are a cleric 6/paladin 4, you can use Channel
// Divinity twice between rests because you are high enough level in the cleric class".
it('2014: a cleric 6 / paladin 4 channels divinity twice, not three times', async () => {
	const g = await loadEdition('srd-2014');
	const c = newCharacter('p', 'P', '5e');
	c.build.classes = [
		classRow({ class: 'class:SRD 5.1:cleric', level: 6 }),
		classRow({
			class: 'class:SRD 5.1:paladin',
			level: 4,
			subclass: 'subclass:SRD 5.1:oathofdevotion',
		}),
	];
	const sheet = deriveSheet(characterSchema.parse(c), g);
	expect(sheet.resources.find((r) => r.id === 'channel_divinity')?.max).toBe(2);
});

// SRD 5.2.1 ▸ Divine Spark: "Roll 1d8 and add your Wisdom modifier … You roll an additional d8 when
// you reach Cleric levels 7 (2d8), 13 (3d8), and 18 (4d8)."
it('2024 Divine Spark rolls the d8s of its cleric level plus the Wisdom modifier', async () => {
	const g = await loadEdition('srd-2024');
	const spark = (level: number) => {
		const c = newCharacter('p', 'P', '5.5e');
		c.build.classes = [classRow({ class: 'class:SRD 5.2.1:cleric', level })];
		c.build.abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 };
		const sheet = deriveSheet(characterSchema.parse(c), g);
		expect(sheet.deriveIssues).toEqual([]);
		return sheet.resourceOptions.find((o) => o.id === 'cleric_divine_spark')?.action;
	};
	expect(spark(2)).toBe('roll:1d8+3');
	expect(spark(7)).toBe('roll:2d8+3');
	expect(spark(18)).toBe('roll:4d8+3');
});

/*
 * The species' saving-throw traits, each said where the defences are said. SRD 5.1: "advantage on
 * saving throws against poison, and … resistance against poison damage" (Dwarven Resilience),
 * "against being charmed" (Fey Ancestry), "against being frightened" (Brave). SRD 5.2.1: the same
 * against the Poisoned, Charmed and Frightened conditions, and Gnomish Cunning's "Advantage on
 * Intelligence, Wisdom, and Charisma saving throws", which has no case and so is a roll mode.
 */
describe.each([
	{
		pack: 'srd-2014',
		source: 'SRD 5.1',
		system: '5e',
		cases: [
			['dwarf', 'poison'],
			['elf', 'charmed'],
			['half_elf', 'charmed'],
			['halfling', 'frightened'],
		],
	},
	{
		pack: 'srd-2024',
		source: 'SRD 5.2.1',
		system: '5.5e',
		cases: [
			['dwarf', 'poisoned'],
			['elf', 'charmed'],
			['halfling', 'frightened'],
		],
	},
] as const)('species saving-throw traits · $system', ({ pack, source, system, cases }) => {
	const sheetOf = (g: ContentGraph, species: string) => {
		const c = newCharacter('s', 'S', system);
		c.build.classes = [classRow({ class: `class:${source}:fighter`, level: 1 })];
		c.build.species = `species:${source}:${species}`;
		return deriveSheet(characterSchema.parse(c), g);
	};
	it('each states its advantage against the case it names', async () => {
		const g = await loadEdition(pack);
		for (const [species, scope] of cases) {
			const sheet = sheetOf(g, species);
			expect(
				sheet.qualifiedDefenses.some(
					(d) => d.target === 'saves' && d.scope === scope && d.swing === 'advantage',
				),
				`${species} against ${scope}`,
			).toBe(true);
			expect(rollEffectsFor(sheet.facts, 'save.con').advantage, species).toBe(false);
		}
		expect(sheetOf(g, 'dwarf').damageSensitivities.resist).toContain('poison');
		expect(sheetOf(g, 'human').qualifiedDefenses).toEqual([]);
	});
});

it('2024 Gnomish Cunning: advantage on Intelligence, Wisdom and Charisma saves, and no other', async () => {
	const g = await loadEdition('srd-2024');
	const c = newCharacter('g', 'G', '5.5e');
	c.build.classes = [classRow({ class: 'class:SRD 5.2.1:wizard', level: 1 })];
	c.build.species = 'species:SRD 5.2.1:gnome';
	const facts = deriveSheet(characterSchema.parse(c), g).facts;
	expect(['int', 'wis', 'cha'].map((a) => rollEffectsFor(facts, `save.${a}`).advantage)).toEqual([
		true,
		true,
		true,
	]);
	expect(rollEffectsFor(facts, 'save.str').advantage).toBe(false);
});

/*
 * SRD 5.2.1 ▸ Boon of Truesight: "You have Truesight with a range of 60 feet." ▸ Boon of Fate: "you can
 * roll 2d4 and apply the total … Once you use this benefit, you can't use it again until you roll
 * Initiative or finish a Short or Long Rest."
 */
it('2024 epic boons: Truesight 60 ft, and Fate a 2d4 with one use back on a rest or initiative', async () => {
	const g = await loadEdition('srd-2024');
	const withFeat = (feat: string) => {
		const c = newCharacter('b', 'B', '5.5e');
		c.build.classes = [classRow({ class: 'class:SRD 5.2.1:fighter', level: 19 })];
		c.build.feats = [`feat:SRD 5.2.1:${feat}`];
		return deriveSheet(characterSchema.parse(c), g);
	};
	expect(withFeat('boon_of_truesight').senses.truesight?.value).toBe(60);
	const fate = withFeat('boon_of_fate');
	expect(fate.resources.find((r) => r.id === 'boon_of_fate')).toMatchObject({
		max: 1,
		name: 'Boon of Fate',
	});
	expect(fate.facts.rolls.find((r) => r.id === 'improve_fate')?.formula).toBe('2d4');
	expect(fate.facts.initiativeRegain).toMatchObject([{ id: 'boon_of_fate', upTo: 1 }]);
	expect(fate.deriveIssues).toEqual([]);
});

// Two picks of one option are two features on the sheet: one per cantrip, keyed apart and named by it.
it('2024: two Agonizing Blasts read as two features, each naming its cantrip', async () => {
	const g = await loadEdition('srd-2024');
	const c = newCharacter('w', 'W', '5.5e');
	c.build.classes = [classRow({ class: 'class:SRD 5.2.1:warlock', level: 5 })];
	c.build.options = {
		warlock_eldritch_invocations: ['agonizing_blast.eldritch_blast', 'agonizing_blast.chill_touch'],
	};
	const blasts = characterFeatures(characterSchema.parse(c), g).filter(
		(f) => f.row.id === 'agonizing_blast',
	);
	expect(blasts.map((f) => f.answer?.id)).toEqual(['eldritch_blast', 'chill_touch']);
	expect(new Set(blasts.map(featureKey)).size).toBe(2);
});

// Every class's "Skills: Choose N from …" is a list of skills a character can take — no fragment of
// the equipment text that once followed it in the 2014 conversion.
describe.each(['srd-2014', 'srd-2024'] as const)('class skill lists · %s', (pack) => {
	it('name only skills, or any', async () => {
		const { SKILL_ABILITY } = await import('../character/skills');
		const g = await loadEdition(pack);
		const system = pack === 'srd-2014' ? '5e' : '5.5e';
		for (const cls of g.list('class', { system })) {
			const from = String(cls.data.skills_from ?? '');
			if (from === 'any') continue;
			const unknown = from.split(',').filter((id) => !(id in SKILL_ABILITY));
			expect(unknown, cls.id).toEqual([]);
		}
	});
});

/*
 * The level-1 pools the class text states. SRD 5.1 ▸ Paladin ▸ Divine Sense: "You can use this
 * feature a number of times equal to 1 + your Charisma modifier. When you finish a long rest, you
 * regain all expended uses." SRD 5.2.1 ▸ Sorcerer ▸ Innate Sorcery: "for 1 minute … The spell save
 * DC of your Sorcerer spells increases by 1. You have Advantage on the attack rolls of Sorcerer
 * spells you cast. You can use this feature twice, and you regain all expended uses of it when you
 * finish a Long Rest." ▸ Ranger ▸ Favored Enemy: "You can cast it twice without expending a spell
 * slot" — the Favored Enemy column reads 2, 3 at 5, 4 at 9, 5 at 13, 6 at 17.
 */
describe('the level-1 class pools', () => {
	const pool = (c: Character, g: ContentGraph, id: string) =>
		deriveSheet(c, g).resources.find((r) => r.id === id);

	it('2014: Divine Sense has 1 + Charisma modifier uses, back on a long rest', async () => {
		const g = await loadEdition('srd-2014');
		const paladin = charOf('SRD 5.1', '5e', 'paladin', 1);
		paladin.build.abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 16 };
		expect(pool(paladin, g, 'divine_sense')?.max).toBe(4);
		expect(pool(paladin, g, 'divine_sense')?.recharge).toMatchObject({ trigger: 'long' });
		const sense = deriveSheet(paladin, g).resourceOptions.find(
			(o) => o.id === 'paladin_divine_sense',
		);
		expect(sense?.actionType).toBe('action');
	});

	it('2024: Favored Enemy casts Hunter’s Mark 2 to 6 times by the table', async () => {
		const g = await loadEdition('srd-2024');
		const uses = (level: number) =>
			pool(charOf('SRD 5.2.1', '5.5e', 'ranger', level), g, 'favored_enemy')?.max;
		expect([1, 4, 5, 9, 13, 17, 20].map(uses)).toEqual([2, 2, 3, 4, 5, 6, 6]);
	});

	it('2024: Innate Sorcery is two uses, and raises only the Sorcerer spells’ DC', async () => {
		const g = await loadEdition('srd-2024');
		const c = charOf('SRD 5.2.1', '5.5e', 'sorcerer', 1);
		c.build.classes.push(classRow({ class: 'class:SRD 5.2.1:wizard', level: 1 }));
		expect(pool(c, g, 'innate_sorcery')?.max).toBe(2);
		const dc = (sheet: ReturnType<typeof deriveSheet>, classId: string) =>
			sheet.spellcasting.classes.find((p) => p.classId === classId)?.saveDC.value;
		const calm = deriveSheet(c, g);
		const effect = g.list('effect', { system: '5.5e' }).find((r) => r.id === 'innate_sorcery');
		c.play.effects = [
			{ iid: 'i1', label: 'Innate Sorcery', effects: effect?.data.effects ?? [], positive: true },
		];
		const unleashed = deriveSheet(characterSchema.parse(c), g);
		expect(dc(unleashed, 'sorcerer')).toBe((dc(calm, 'sorcerer') ?? 0) + 1);
		expect(dc(unleashed, 'wizard')).toBe(dc(calm, 'wizard'));
		// advantage on a sorcerer's spell attack, not on a wizard's, and not on a sword
		const advantageOn = (scopes: string[]) =>
			rollEffectsFor(unleashed.facts, 'attack', new Set(scopes)).advantage;
		expect(advantageOn(['fire_bolt', 'spell', 'sorcerer'])).toBe(true);
		expect(advantageOn(['fire_bolt', 'spell', 'wizard'])).toBe(false);
		expect(advantageOn(['melee', 'str', 'longsword'])).toBe(false);
		expect(unleashed.deriveIssues).toEqual([]);
	});
});

/*
 * SRD 5.1 ▸ Ranger ▸ Favored Enemy: "Choose a type of favored enemy: aberrations, beasts, … or
 * undead. Alternatively, you can select two races of humanoid … you also learn one language of
 * your choice … You choose one additional favored enemy, as well as an associated language, at 6th
 * and 14th level." ▸ Natural Explorer: "arctic, coast, desert, forest, grassland, mountain, or
 * swamp … additional favored terrain types at 6th and 10th level." ▸ Dragon Ancestor: ten dragons;
 * "You can speak, read, and write Draconic." ▸ Druid ▸ Druidic: "You know Druidic". ▸ Rogue ▸
 * Thieves' Cant. SRD 5.2.1 ▸ Rogue ▸ Thieves' Cant: "You know Thieves' Cant and one other language
 * of your choice".
 */
describe('2014 level-1 choices, and the languages a feature teaches', () => {
	const offered = (g: ContentGraph, feature: string) => {
		const row = g.list('class_feature', { system: '5e' }).find((r) => r.id === feature);
		return row ? optionsOf(g, row).length : 0;
	};
	const learned = (c: Character, g: ContentGraph) => {
		const classes = c.build.classes.map((e) => ({
			classId: e.class,
			subclassId: e.subclass ?? null,
			level: e.level,
		}));
		const found = featureLanguages(classes, g, c.system, c.build.options);
		return { ids: found.granted.map((x) => x.row.id), choices: found.choices };
	};

	it('2014: Favored Enemy, Natural Explorer and Dragon Ancestor offer what the book lists', async () => {
		const g = await loadEdition('srd-2014');
		expect(offered(g, 'ranger_favored_enemy')).toBe(14);
		expect(offered(g, 'ranger_natural_explorer')).toBe(7);
		expect(offered(g, 'draconicbloodline_dragon_ancestor')).toBe(10);
	});

	it('2014: each favored enemy teaches a language of choice; a dragon ancestor Draconic', async () => {
		const g = await loadEdition('srd-2014');
		const ranger = charOf('SRD 5.1', '5e', 'ranger', 6);
		ranger.build.options = { ranger_favored_enemy: ['favored_enemy_undead', 'favored_enemy_fey'] };
		expect(learned(ranger, g)).toEqual({ ids: [], choices: 2 });
		const sorcerer = charOf('SRD 5.1', '5e', 'sorcerer', 1);
		sorcerer.build.classes = [
			classRow({
				class: 'class:SRD 5.1:sorcerer',
				subclass: 'subclass:SRD 5.1:draconicbloodline',
				level: 1,
			}),
		];
		expect(learned(sorcerer, g).ids).toEqual(['draconic']);
		expect(learned(charOf('SRD 5.1', '5e', 'druid', 1), g).ids).toEqual(['druidic']);
		expect(learned(charOf('SRD 5.1', '5e', 'rogue', 1), g).ids).toEqual(['thieves_cant']);
		const languages = g.list('language', { system: '5e' }).map((r) => r.id);
		expect(languages).toEqual(expect.arrayContaining(['druidic', 'thieves_cant', 'draconic']));
	});

	it('2024: Druidic, and Thieves’ Cant with one language of choice', async () => {
		const g = await loadEdition('srd-2024');
		expect(learned(charOf('SRD 5.2.1', '5.5e', 'druid', 1), g)).toEqual({
			ids: ['druidic'],
			choices: 0,
		});
		expect(learned(charOf('SRD 5.2.1', '5.5e', 'rogue', 1), g)).toEqual({
			ids: ['thieves_cant'],
			choices: 1,
		});
	});
});

/*
 * SRD 5.1 ▸ Life Domain ▸ Disciple of Life: "Whenever you use a spell of 1st level or higher to
 * restore hit points to a creature, the creature regains additional hit points equal to 2 + the
 * spell's level." SRD 5.2.1, at Cleric level 3: "additional Hit Points equal 2 plus the spell
 * slot's level." The value names the slot, so it is read at the cast.
 */
describe('Disciple of Life heals by the slot it is cast from', () => {
	it.each([
		['srd-2014', 'SRD 5.1', '5e', 'lifedomain', 1] as const,
		['srd-2024', 'SRD 5.2.1', '5.5e', 'life_domain', 3] as const,
	])('%s', async (dir, source, system, subclass, level) => {
		const g = await loadEdition(dir);
		const c = charOf(source, system, 'cleric', level);
		c.build.classes = [
			classRow({
				class: `class:${source}:cleric`,
				subclass: `subclass:${source}:${subclass}`,
				level,
			}),
		];
		const sheet = deriveSheet(c, g);
		expect(sheet.deriveIssues).toEqual([]);
		const base = sheet.castCtx;
		if (!base) throw new Error('no cast context');
		const heal = (slot: number, spellLevel: number) =>
			rollEffectsFor(
				sheet.facts,
				'heal',
				new Set(['cure_wounds', 'spell', 'cleric']),
				withCastSlot(base, slot, spellLevel),
			).flat;
		expect(heal(1, 1)).toBe(3);
		expect(heal(3, 1)).toBe(5);
		expect(heal(0, 0)).toBe(0); // a cantrip has no slot
		// no Life Domain, no bonus
		expect(
			rollEffectsFor(
				deriveSheet(charOf(source, system, 'cleric', level), g).facts,
				'heal',
				new Set(['cure_wounds', 'spell', 'cleric']),
				withCastSlot(base, 1, 1),
			).flat,
		).toBe(0);
	});
});

/*
 * SRD 5.1 ▸ Monk ▸ Martial Arts: "monk weapons, which are shortswords and any simple melee weapons
 * that don't have the two-handed or heavy property … while you are unarmed or wielding only monk
 * weapons and you aren't wearing armor or wielding a shield: You can use Dexterity instead of
 * Strength … You can roll a d4 in place of the normal damage". SRD 5.2.1: "Simple Melee weapons;
 * Martial Melee weapons that have the Light property … roll 1d6 in place of the normal damage".
 */
describe('Martial Arts: a monk’s Dexterity and die', () => {
	const monk = (source: string, system: '5e' | '5.5e', items: string[]) => {
		const c = charOf(source, system, 'monk', 1);
		c.build.abilities = { str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 10 };
		c.build.inventory = items.map((id) =>
			inventoryRow({ item: `item:${source}:${id}`, qty: 1, equipped: true, attuned: false }),
		);
		return c;
	};
	const rows = (c: Character, g: ContentGraph) =>
		computeAttacks(c, deriveSheet(c, g), g).map((a) => ({
			id: a.id,
			toHit: a.toHit,
			damage: formatDamageParts(a.damageParts),
			swap: a.finesse?.ability,
		}));

	it('2014: a quarterstaff and the fists swing with Dexterity; the fists roll the d4', async () => {
		const g = await loadEdition('srd-2014');
		expect(rows(monk('SRD 5.1', '5e', ['quarterstaff']), g)).toEqual([
			{ id: 'quarterstaff', toHit: 5, damage: '1d6 +3 bludgeoning', swap: 'dex' },
			{ id: 'unarmed_strike', toHit: 5, damage: '1d4 +3 bludgeoning', swap: 'dex' },
		]);
	});

	it('2014: a greatclub is no monk weapon, and holding one ends Martial Arts', async () => {
		const g = await loadEdition('srd-2014');
		expect(rows(monk('SRD 5.1', '5e', ['greatclub']), g)).toEqual([
			{ id: 'greatclub', toHit: 2, damage: '1d8 bludgeoning', swap: undefined },
			{ id: 'unarmed_strike', toHit: 2, damage: '1 bludgeoning', swap: undefined },
		]);
	});

	it('2014: a shield ends it', async () => {
		const g = await loadEdition('srd-2014');
		const shielded = rows(monk('SRD 5.1', '5e', ['shortsword', 'shield']), g);
		expect(shielded.find((r) => r.id === 'unarmed_strike')?.swap).toBeUndefined();
	});

	it('2024: a dagger rolls the d6 in place of its d4; a light martial weapon is a monk weapon', async () => {
		const g = await loadEdition('srd-2024');
		const out = rows(monk('SRD 5.2.1', '5.5e', ['dagger', 'scimitar']), g);
		expect(out).toEqual([
			{ id: 'dagger', toHit: 5, damage: '1d6 +3 piercing', swap: 'dex' },
			{ id: 'scimitar', toHit: 5, damage: '1d6 +3 slashing', swap: 'dex' },
			{ id: 'unarmed_strike', toHit: 5, damage: '1d6 +3 bludgeoning', swap: 'dex' },
		]);
	});

	it('the player may still swing a monk weapon with Strength', async () => {
		const g = await loadEdition('srd-2024');
		const c = monk('SRD 5.2.1', '5.5e', []);
		c.build.finesseAbility = { unarmed_strike: 'str' };
		expect(rows(c, g)).toEqual([
			{ id: 'unarmed_strike', toHit: 2, damage: '1d6 bludgeoning', swap: 'str' },
		]);
	});
});

/*
 * SRD 5.1 ▸ Life Domain Spells: "1st bless, cure wounds; 3rd lesser restoration, spiritual
 * weapon …" — "you always have them prepared, and they don't count against the number of spells you
 * can prepare each day". ▸ The Fiend ▸ Expanded Spell List: "The following spells are added to the
 * warlock spell list for you." SRD 5.2.1 ▸ Druidic: "you always have the Speak with Animals spell
 * prepared"; ▸ Favored Enemy: "You always have the Hunter's Mark spell prepared"; ▸ Fiend Spells:
 * "3 Burning Hands, Command, Scorching Ray, Suggestion … 9 Geas, Insect Plague".
 */
describe('spells a feature always has prepared', () => {
	const withSubclass = (
		source: string,
		system: '5e' | '5.5e',
		cls: string,
		sub: string,
		level: number,
	) => {
		const c = charOf(source, system, cls, level);
		c.build.classes = [
			classRow({ class: `class:${source}:${cls}`, subclass: `subclass:${source}:${sub}`, level }),
		];
		return c;
	};
	const granted = (c: Character, g: ContentGraph) =>
		deriveSheet(c, g)
			.spellcasting.classes.flatMap((p) => p.grantedSpells)
			.map((ref) => ref.split(':').pop())
			.sort();

	it('2014 Circle of the Land learns an extra cantrip before its chosen terrain gives spells', async () => {
		const graph = await loadEdition('srd-2014');
		const druid = withSubclass('SRD 5.1', '5e', 'druid', 'circleoftheland', 2);
		druid.build.options.circleoftheland_circle_spells = ['circle_land_arctic'];
		expect(deriveSheet(druid, graph).spellcasting.classes[0]?.cantripCap).toBe(3);
		expect(granted(druid, graph)).toEqual([]);
		const entry = druid.build.classes[0];
		if (!entry) throw new Error('a druid has a class');
		entry.level = 3;
		expect(granted(druid, graph)).toEqual(['hold_person', 'spike_growth']);
	});

	it('2024 Circle of the Land replaces its prepared spells only on a long rest', async () => {
		const graph = await loadEdition('srd-2024');
		const druid = withSubclass('SRD 5.2.1', '5.5e', 'druid', 'circle_of_the_land', 3);
		const feature = 'circle_of_the_land_circle_of_the_land_spells';
		druid.build.options[feature] = ['circle_land_arid'];
		const derive = (character: Character) => deriveSheet(character, graph);
		const ctx = { graph, derive, locale: 'en' };
		const choice = { options: { [feature]: 'circle_land_polar' } };
		expect(granted(druid, graph)).toContain('fire_bolt');
		expect(restOptionGroups(druid, graph, 'short')).toEqual([]);
		expect(rest(druid, { kind: 'short', choice }, ctx).character.build.options[feature]).toEqual([
			'circle_land_arid',
		]);
		const rested = rest(druid, { kind: 'long', choice }, ctx).character;
		expect(granted(rested, graph)).toContain('ray_of_frost');
		expect(granted(rested, graph)).not.toContain('fire_bolt');
	});

	it('2014: a Life cleric has bless and cure wounds at 1st, two more at 3rd', async () => {
		const g = await loadEdition('srd-2014');
		expect(granted(withSubclass('SRD 5.1', '5e', 'cleric', 'lifedomain', 1), g)).toEqual([
			'bless',
			'cure_wounds',
		]);
		const at3 = withSubclass('SRD 5.1', '5e', 'cleric', 'lifedomain', 3);
		expect(granted(at3, g)).toEqual([
			'bless',
			'cure_wounds',
			'lesser_restoration',
			'spiritual_weapon',
		]);
		// always prepared, and never counted: the spell list shows them, the prepared tally does not
		const sheet = deriveSheet(at3, g);
		const entries = spellEntries(at3, sheet);
		expect(entries.every((e) => e.alwaysPrepared)).toBe(true);
		expect(preparedTalliesByClass(entries, sheet, g)[0]?.count ?? 0).toBe(0);
	});

	it('2014: the Fiend adds its spells to the warlock list without preparing them', async () => {
		const g = await loadEdition('srd-2014');
		const c = withSubclass('SRD 5.1', '5e', 'warlock', 'thefiend', 1);
		const sheet = deriveSheet(c, g);
		const warlock = sheet.spellcasting.classes[0];
		expect(warlock?.grantedSpells).toEqual([]);
		expect(warlock?.accessSpellIds).toContain('spell:SRD 5.1:burning_hands');
		expect(warlock?.accessSpellIds).toContain('spell:SRD 5.1:hallow');
	});

	it('2024: Druidic and Favored Enemy at 1st; the Fiend’s table by warlock level', async () => {
		const g = await loadEdition('srd-2024');
		expect(granted(charOf('SRD 5.2.1', '5.5e', 'druid', 1), g)).toEqual(['speak_with_animals']);
		expect(granted(charOf('SRD 5.2.1', '5.5e', 'ranger', 1), g)).toEqual(['hunters_mark']);
		const fiend = (level: number) =>
			granted(withSubclass('SRD 5.2.1', '5.5e', 'warlock', 'fiend_patron', level), g);
		expect(fiend(3)).toEqual(['burning_hands', 'command', 'scorching_ray', 'suggestion']);
		expect(fiend(9)).toHaveLength(10);
	});

	it('every shipped grant names a spell of its own edition', async () => {
		for (const [dir, system] of [
			['srd-2014', '5e'],
			['srd-2024', '5.5e'],
		] as const)
			expect(levelLadderIssues(await loadEdition(dir), system)).toEqual([]);
	});
});
