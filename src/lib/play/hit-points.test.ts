/*
 * The hit-point actions driven with no view-model and no screen: a character, an intent, and the
 * character that comes back. What the sheet's own tests cannot show is asserted here — that the
 * input is never written to, and that the rules which follow a change in hit points hold inside the
 * action rather than in whatever happened to be watching.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { loadPacks } from '../../test-support/real-content';
import { rngSequence } from '../../test-support/rng';
import { EFFECT_CAUSE, newCharacter, type Character, classRow } from '#lib/character/schema.ts';
import { deriveSheet } from '#lib/character/derive.ts';
import type { ContentGraph } from '#lib/content/loader.ts';
import {
	heal,
	die,
	hitPointMaximum,
	isStable,
	revive,
	rollConcentrationSave,
	rollDeathSave,
	setDeathSavePip,
	setTempHp,
	takeBackLastSave,
	takeDamage,
} from './hit-points';
import type { PlayContext } from './outcome';
import { settlePlay } from './settle';

const EDITIONS = {
	'5e': { pack: 'srd-2014', source: 'SRD 5.1' },
	'5.5e': { pack: 'srd-2024', source: 'SRD 5.2.1' },
} as const;
type System = keyof typeof EDITIONS;

const graphs = {} as Record<System, ContentGraph>;
beforeAll(async () => {
	graphs['5e'] = await loadPacks('srd-2014');
	graphs['5.5e'] = await loadPacks('srd-2024');
});

/** Freeze a value all the way down, so an action that writes to its input throws. */
function frozen<T>(value: T): T {
	if (value && typeof value === 'object' && !Object.isFrozen(value)) {
		Object.freeze(value);
		Object.values(value).forEach(frozen);
	}
	return value;
}

/** The d20 face a raw draw lands on is `1 + floor(draw * 20)`. */
const face = (n: number) => (n - 1) / 20;

describe.each(['5e', '5.5e'] as const)('hit-point actions · %s', (system) => {
	const { source } = EDITIONS[system];
	const ctx = (...draws: number[]): PlayContext => ({
		derive: (character) => deriveSheet(character, graphs[system]),
		locale: 'en',
		graph: graphs[system],
		...(draws.length ? { rng: rngSequence(...draws) } : {}),
	});
	const maxOf = (c: Character) => hitPointMaximum(c, deriveSheet(c, graphs[system]));

	/** A level-5 fighter at full hit points, frozen. */
	function fighter(edit: (c: Character) => void = () => {}): Character {
		const c = newCharacter('probe', 'Probe', system);
		c.build.classes = [classRow({ class: `class:${source}:fighter`, level: 5 })];
		c.build.abilities = { str: 14, dex: 14, con: 14, int: 10, wis: 10, cha: 10 };
		c.play.hp.current = maxOf(c);
		edit(c);
		return frozen(c);
	}

	it('a hit soaks temp HP first, records itself, and leaves its input alone', () => {
		const c = fighter((x) => (x.play.hp.temp = 4));
		const full = c.play.hp.current;
		const out = takeDamage(c, { amount: 10, type: null }, ctx());
		expect(out.character.play.hp).toMatchObject({ current: full - 6, temp: 0 });
		expect(out.log.map((line) => line.name.key)).toEqual(['combat.log.damageTaken']);
		expect(c.play.hp).toMatchObject({ current: full, temp: 4 });
	});

	it('a hit while concentrating leaves a save owed, at the DC the edition caps', () => {
		const spell = `spell:${source}:bless`;
		const c = fighter((x) => {
			x.play.hp = { current: 200, max: 200, temp: 0 };
			x.play.concentration = spell;
		});
		const hit = (amount: number) => takeDamage(c, { amount, type: null }, ctx()).concentrationSave;
		expect(hit(6)).toEqual({ dc: 10, damage: 6, spell });
		expect(hit(70)).toEqual({ dc: system === '5.5e' ? 30 : 35, damage: 70, spell });
	});

	it('damage at 0 HP is a death-save failure, and the third kills', () => {
		const c = fighter((x) => {
			x.play.hp.current = 0;
			x.play.deathSaves = { successes: 0, failures: 2 };
		});
		const out = takeDamage(c, { amount: 1, type: null }, ctx());
		expect(out.character.play.deathSaves.failures).toBe(3);
		expect(out.character.play.death).toMatchObject({ cause: 'death_saves' });
		// the failure is said; the death is the hit-point block's to say
		expect(out.notices.map((notice) => notice.text)).toMatchObject([
			{ key: 'combat.notice.deathFailureFromDamage' },
		]);
	});

	it('a remainder as large as the maximum kills outright', () => {
		const c = fighter((x) => (x.play.hp.current = 3));
		const out = takeDamage(c, { amount: 3 + maxOf(c), type: null }, ctx());
		expect(out.character.play.death).toMatchObject({ cause: 'massive_damage' });
	});

	it('temp HP stays a whole number the save can hold', () => {
		const c = fighter();
		expect(setTempHp(c, { amount: 2.5 }).character.play.hp.temp).toBe(3);
		const infinite = setTempHp(c, { amount: Infinity });
		expect(infinite.refused).toBe(true);
		expect(infinite.character.play.hp.temp).toBe(0);
	});

	it('healing out of 0 HP resets the death-save track inside the action', () => {
		const c = fighter((x) => {
			x.play.hp.current = 0;
			x.play.deathSaves = { successes: 1, failures: 2 };
		});
		const out = heal(c, { amount: 5 }, ctx());
		expect(out.character.play.hp.current).toBe(5);
		expect(out.character.play.deathSaves).toEqual({ successes: 0, failures: 0 });
		expect(out.log[0]?.name.values).toEqual({ restored: 5 });
	});

	it('a death save reads the die: 20 stands you up, 1 is two failures, three successes stabilise', () => {
		const down = fighter((x) => {
			x.play.hp.current = 0;
			x.play.deathSaves = { successes: 2, failures: 1 };
		});
		const stoodUp = rollDeathSave(down, ctx(face(20))).character.play;
		expect(stoodUp.hp.current).toBe(1);
		expect(stoodUp.deathSaves).toEqual({ successes: 0, failures: 0 });

		const died = rollDeathSave(down, ctx(face(1))).character.play;
		expect(died.death).toMatchObject({ cause: 'death_saves' });

		const stable = rollDeathSave(down, ctx(face(12)));
		expect(stable.character.play.deathSaves).toEqual({ successes: 3, failures: 0 });
		expect(isStable(stable.character.play)).toBe(true);
		expect(stable.character.play.hp.current).toBe(0);
		expect(stable.log[0]?.rolled?.total).toBe(12);
		// recorded, and no card raised over the block that already shows it
		expect(stable.log[0]?.quiet).toBe(true);
	});

	it('a stable character rolls no death save, and any damage starts the dying again', () => {
		const stable = fighter((x) => {
			x.play.hp.current = 0;
			x.play.deathSaves = { successes: 3, failures: 0 };
		});
		const rolled = rollDeathSave(stable, ctx(face(1)));
		expect(rolled.refused).toBe(true);
		expect(rolled.character).toBe(stable);

		const hit = takeDamage(stable, { amount: 1, type: null }, ctx()).character.play;
		expect(hit.deathSaves).toEqual({ successes: 0, failures: 1 });
		expect(isStable(hit)).toBe(false);

		const pressed = setDeathSavePip(stable, { kind: 'failures', index: 0 }).character.play;
		expect(pressed.deathSaves).toEqual({ successes: 0, failures: 1 });

		const healed = heal(stable, { amount: 4 }, ctx()).character.play;
		expect(healed.deathSaves).toEqual({ successes: 0, failures: 0 });
		expect(isStable(healed)).toBe(false);
	});

	it('the save that ended it can be taken back, and a death the track did not cause cannot', () => {
		const stable = fighter((x) => {
			x.play.hp.current = 0;
			x.play.deathSaves = { successes: 3, failures: 0 };
		});
		expect(takeBackLastSave(stable).character.play.deathSaves).toEqual({
			successes: 2,
			failures: 0,
		});

		const killed = fighter((x) => {
			x.play.hp.current = 0;
			x.play.deathSaves = { successes: 1, failures: 3 };
			x.play.death = { cause: 'death_saves' };
		});
		const back = takeBackLastSave(killed).character.play;
		expect(back.death).toBeNull();
		expect(back.deathSaves).toEqual({ successes: 1, failures: 2 });

		const crushed = fighter((x) => {
			x.play.hp.current = 0;
			x.play.death = { cause: 'massive_damage' };
		});
		expect(takeBackLastSave(crushed).refused).toBe(true);
		expect(takeBackLastSave(fighter()).refused).toBe(true);
	});

	it('nobody above 0 hit points rolls a death save', () => {
		expect(rollDeathSave(fighter(), ctx(face(1))).refused).toBe(true);
	});

	it('the third pip by hand means what the rolled one means', () => {
		const down = fighter((x) => {
			x.play.hp.current = 0;
			x.play.deathSaves = { successes: 2, failures: 2 };
		});
		expect(
			setDeathSavePip(down, { kind: 'successes', index: 2 }).character.play.deathSaves,
		).toEqual({ successes: 3, failures: 0 });
		expect(
			setDeathSavePip(down, { kind: 'failures', index: 2 }).character.play.death,
		).toMatchObject({
			cause: 'death_saves',
		});
	});

	it('a missed concentration save ends the spell and takes its effect down', () => {
		const spell = `spell:${source}:bless`;
		const c = fighter((x) => {
			x.play.concentration = spell;
			x.play.effects = [{ iid: 'a', label: 'Bless', source: spell, effects: [], positive: true }];
		});
		const missed = rollConcentrationSave(c, { dc: 25 }, ctx(face(2)));
		expect(missed.character.play.concentration).toBeNull();
		expect(missed.character.play.effects).toEqual([]);
		const held = rollConcentrationSave(c, {}, ctx(face(20)));
		expect(held.character).toBe(c);
	});

	it('a drop to 0 puts on Unconscious; a hit point back takes off that one alone', () => {
		const sleep = {
			iid: 'sleep',
			label: 'Sleep',
			effects: ['apply_condition:unconscious'],
			positive: false,
		};
		const full = fighter();
		const down = takeDamage(full, { amount: maxOf(full), type: null }, ctx()).character;
		const fallen = down.play.effects.filter((effect) => effect.cause === EFFECT_CAUSE.zeroHp);
		expect(down.play.hp.current).toBe(0);
		expect(fallen).toHaveLength(1);
		expect(fallen[0]?.effects).toEqual(['apply_condition:unconscious']);
		expect(deriveSheet(down, graphs[system]).facts.conditions).toContain('unconscious');

		// a hit at 0 is no new drop, and one taken off by hand stays off until the next
		const byHand = { ...down, play: { ...down.play, effects: [] } };
		expect(takeDamage(byHand, { amount: 1, type: null }, ctx()).character.play.effects).toEqual([]);

		const asleep = { ...down, play: { ...down.play, effects: [...down.play.effects, sleep] } };
		const healed = heal(asleep, { amount: 3 }, ctx()).character;
		expect(healed.play.effects.map((effect) => effect.iid)).toEqual(['sleep']);
	});

	it('a blow that kills outright puts on no Unconscious', () => {
		const c = fighter();
		const dead = takeDamage(c, { amount: maxOf(c) * 3, type: null }, ctx()).character;
		expect(dead.play.death).not.toBeNull();
		expect(dead.play.effects).toEqual([]);
	});

	it('a drop to 0 ends concentration and names the spell it ended', () => {
		const spell = `spell:${source}:bless`;
		const c = fighter((x) => {
			x.play.concentration = spell;
		});
		const down = takeDamage(c, { amount: 999, type: null }, ctx());
		expect(down.character.play.concentration).toBeNull();
		expect(down.notices).toContainEqual(
			expect.objectContaining({
				text: { key: 'combat.notice.concentrationEnded' },
				rows: { spell },
			}),
		);
	});

	it('revival clears death, floors hit points at 1 and takes one level of exhaustion', () => {
		const c = fighter((x) => {
			x.play.hp.current = 0;
			x.play.death = { cause: 'exhaustion' };
			x.play.exhaustion = 6;
			x.play.deathSaves = { successes: 0, failures: 3 };
		});
		expect(revive(c).notices).toEqual([]);
		const play = revive(c).character.play;
		expect(play).toMatchObject({ death: null, exhaustion: 5 });
		expect(play.hp.current).toBe(1);
		expect(play.deathSaves).toEqual({ successes: 0, failures: 0 });
	});

	it('a revival takes one level off the exhaustion they DIED with — once, whoever took it', () => {
		const top = 6;
		const died = die(
			fighter((x) => (x.play.exhaustion = top)),
			'exhaustion',
		).character;
		expect(died.play.death).toEqual({ cause: 'exhaustion', exhaustion: top });
		// revived as they lie: one fewer
		expect(revive(died).character.play.exhaustion).toBe(top - 1);
		// the player already took that level off by hand while the character lay dead
		const lowered = { ...died, play: { ...died.play, exhaustion: top - 1 } };
		expect(revive(lowered).character.play.exhaustion).toBe(top - 1);
		// lowered further than that, a revival does not put a level back
		const rested = { ...died, play: { ...died.play, exhaustion: 2 } };
		expect(revive(rested).character.play.exhaustion).toBe(2);
		// a death recorded before the level was kept still loses one
		const old = { ...died, play: { ...died.play, death: { cause: 'exhaustion' as const } } };
		expect(revive(old).character.play.exhaustion).toBe(top - 1);
	});

	it('current hit points are pulled down to a maximum that dropped', () => {
		const c = fighter((x) => (x.play.hp = { current: 40, max: 12, temp: 0 }));
		expect(settlePlay(c, ctx()).character.play.hp.current).toBe(12);
		const level = fighter();
		expect(settlePlay(level, ctx()).character).toBe(level);
	});
});

/*
 * SRD 5.1 — "if you revert as a result of dropping to 0 hit points, any excess damage carries over
 * to your normal form." Only the 2014 form has hit points of its own.
 */
describe('hit-point actions · a hit that breaks a form', () => {
	it('carries the excess to the character, counted against their own maximum', () => {
		const wolf = 'monster:SRD 5.1:wolf';
		const c = newCharacter('fern', 'Fern', '5e');
		c.build.classes = [classRow({ class: 'class:SRD 5.1:druid', level: 4 })];
		c.build.abilities = { str: 8, dex: 12, con: 14, int: 10, wis: 16, cha: 10 };
		const derive = (character: Character) => deriveSheet(character, graphs['5e']);
		const own = hitPointMaximum(c, derive(c));
		c.play.form = { id: 'wild_shape', monster: wolf, hpBefore: own, worn: [] };
		c.play.effects = [{ iid: 'w', label: 'Wolf', source: wolf, effects: [], positive: true }];
		c.play.hp.current = 1;
		const out = takeDamage(
			frozen(c),
			{ amount: 10, type: null },
			{ derive, graph: graphs['5e'], locale: 'en' },
		);
		expect(out.character.play.form).toBeNull();
		expect(out.character.play.effects).toEqual([]);
		// 10 damage with 1 hit point left: revert and take 9 — and NOT clamped to the wolf's maximum
		expect(out.character.play.hp.current).toBe(own - 9);
		expect(out.notices[0]).toMatchObject({
			text: { key: 'combat.notice.formBroken' },
			description: { values: { excess: 9 } },
			rows: { name: wolf },
		});
	});
});
