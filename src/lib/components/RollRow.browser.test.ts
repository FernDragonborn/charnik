import '#lib/styles/app.css';
import { beforeAll, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { startI18n } from '#lib/i18n/index.ts';
import { DIE_ROLE, type RolledDie } from '#lib/rules/dice.ts';
import { ROLL_LAYOUT, type RollToastAttack, type RollToastModel } from '#lib/dice/roll-toast.ts';
import RollRow from './RollRow.svelte';

const die = (sides: number, value: number): RolledDie => ({
	sides,
	value,
	face: value,
	sign: 1,
	detail: String(value),
	role: DIE_ROLE.pool,
});
/** A beam with Hex on it: force and necrotic, each its own part. */
const beam = (d20: number, force: number, necrotic: number): RollToastAttack => ({
	chips: [die(20, d20)],
	mod: 5,
	subtotal: d20 + 5,
	natural: d20,
	damage: [
		{ type: 'force', chips: [die(10, force)], mod: 0, total: force },
		{ type: 'necrotic', chips: [die(6, necrotic)], mod: 0, total: necrotic },
	],
	damageTotal: force + necrotic,
});
const volley: RollToastModel = {
	label: 'Eldritch Blast',
	attacks: [beam(14, 7, 4), beam(5, 4, 2)],
	damaging: true,
	tested: true,
	byType: [
		{ type: 'force', total: 11 },
		{ type: 'necrotic', total: 6 },
	],
	total: 17,
};

beforeAll(async () => {
	await startI18n('en');
});

describe('a volley on the last-roll strip', () => {
	it('is a column per attack, each part of the damage under it with its glyph', async () => {
		const screen = await render(RollRow, { model: volley, layout: ROLL_LAYOUT.strip });
		await expect.element(screen.getByText('Attack 1')).toBeInTheDocument();
		await expect.element(screen.getByText('to hit · d20 14 + 5')).toBeInTheDocument();
		await expect.element(screen.getByText('19', { exact: true })).toBeVisible();
		const dice = screen.container.querySelectorAll('.volley-die');
		expect(dice).toHaveLength(2);
		// force and necrotic: each part carries its glyph, and nothing sums them
		expect(dice[0]?.querySelectorAll('.volley-part svg')).toHaveLength(2);
		expect(screen.container.textContent).not.toContain('17');
	});

	it('says one damage type once, after the dice, and the parts go bare', async () => {
		const forceOnly = (a: RollToastAttack): RollToastAttack => ({
			...a,
			damage: a.damage.slice(0, 1),
		});
		const model = {
			...volley,
			attacks: volley.attacks.map(forceOnly),
			byType: [{ type: 'force', total: 11 }],
		};
		const screen = await render(RollRow, { model, layout: ROLL_LAYOUT.strip });
		expect(screen.container.querySelectorAll('.volley-part svg')).toHaveLength(0);
		expect(screen.container.querySelectorAll('.volley-types svg')).toHaveLength(1);
	});

	it('a natural 1 says miss in place of its damage', async () => {
		const model = { ...volley, attacks: [beam(1, 7, 4), beam(12, 3, 2)] };
		const screen = await render(RollRow, { model, layout: ROLL_LAYOUT.strip });
		const fumble = screen.container.querySelector('.volley-die.nat-1');
		expect(fumble?.textContent).toContain('miss');
		expect(fumble?.querySelector('.volley-part')).toBeNull();
	});

	it('says one attack as what hit and what it dealt, the dice under each', async () => {
		const single = { ...volley, attacks: [beam(14, 7, 4)], total: 11 };
		const screen = await render(RollRow, { model: single, layout: ROLL_LAYOUT.strip });
		await expect.element(screen.getByText('Attack 1')).not.toBeInTheDocument();
		const answers = [...screen.container.querySelectorAll('.strip-answer')];
		expect(
			answers.map((answer) => answer.querySelector('.strip-sum, .d20-face')?.textContent.trim()),
		).toEqual(['19', '11']);
		// two types under one sum: each part says its own
		expect(answers[1]?.querySelectorAll('.strip-dice .roll-damage-part')).toHaveLength(2);
	});

	it('names a big pool instead of drawing its dice', async () => {
		const pool = Array.from({ length: 8 }, () => die(6, 3));
		const fireball: RollToastAttack = {
			chips: [],
			mod: 0,
			subtotal: 0,
			damage: [{ type: 'fire', chips: pool, mod: 0, total: 24 }],
			damageTotal: 24,
		};
		const model = { ...volley, attacks: [fireball], tested: false, byType: [], total: 24 };
		const screen = await render(RollRow, { model, layout: ROLL_LAYOUT.strip });
		await expect.element(screen.getByText('8d6')).toBeVisible();
		expect(screen.container.querySelectorAll('.strip-answer')).toHaveLength(1);
	});
});

describe('attacks in the log', () => {
	const attack = (screen: Awaited<ReturnType<typeof render>>, name: RegExp) =>
		screen.getByRole('button', { name });

	it('a press on a throw re-reads that throw', async () => {
		const pressed: number[] = [];
		const screen = await render(RollRow, {
			model: volley,
			layout: ROLL_LAYOUT.log,
			onAdvantage: (index) => pressed.push(index),
		});
		await attack(screen, /Attack 2, to hit 10, damage 6/).click();
		await attack(screen, /Attack 1, to hit 19, damage 11/).click();
		expect(pressed).toEqual([1, 0]);
		await expect.element(screen.getByText('17', { exact: true })).toBeVisible();
	});

	it('keeps counting past the first band', async () => {
		const pressed: number[] = [];
		const seven = { ...volley, attacks: Array.from({ length: 7 }, () => beam(14, 7, 4)) };
		const screen = await render(RollRow, {
			model: seven,
			layout: ROLL_LAYOUT.log,
			onAdvantage: (index) => pressed.push(index),
		});
		await attack(screen, /Attack 7/).click();
		expect(pressed).toEqual([6]);
	});

	it('one attack is a line with no total, and its name opens the dice', async () => {
		let toggled = 0;
		const single = { ...volley, attacks: [beam(14, 7, 4)], total: 11, byType: [] };
		const screen = await render(RollRow, {
			model: single,
			layout: ROLL_LAYOUT.log,
			onAdvantage: () => undefined,
			onDiceToggle: () => toggled++,
		});
		await expect.element(screen.getByText('total')).not.toBeInTheDocument();
		await attack(screen, /^Eldritch Blast$/).click();
		expect(toggled).toBe(1);
	});

	it('a natural 1 says miss in place of its damage', async () => {
		const screen = await render(RollRow, {
			model: { ...volley, attacks: [beam(1, 7, 4), beam(14, 4, 2)], total: 6 },
			layout: ROLL_LAYOUT.log,
			onAdvantage: () => undefined,
		});
		await expect.element(attack(screen, /Attack 1, to hit 6, damage miss/)).toBeVisible();
	});
});
