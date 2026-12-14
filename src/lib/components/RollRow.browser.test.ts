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
	it('is a box per attack in the phone layout, each with its parts by type', async () => {
		const screen = await render(RollRow, { model: volley, layout: ROLL_LAYOUT.boxes });
		await expect.element(screen.getByText('Attack 1')).toBeVisible();
		await expect.element(screen.getByText('Attack 2')).toBeVisible();
		await expect.element(screen.getByText('to hit · d20 14 + 5')).toBeVisible();
		await expect.element(screen.getByText('to hit · d20 5 + 5')).toBeVisible();
		await expect.element(screen.getByText('11', { exact: true }).first()).toBeVisible();
		await expect.element(screen.getByText('2 attacks')).toBeVisible();
	});

	it('stays a one-line summary in the strip layout', async () => {
		const screen = await render(RollRow, { model: volley, layout: ROLL_LAYOUT.strip });
		await expect.element(screen.getByText('Attack 1')).not.toBeInTheDocument();
		await expect.element(screen.getByText('2 attacks')).toBeVisible();
		await expect.element(screen.getByText('17', { exact: true })).toBeVisible();
	});

	it('is the strip in the phone layout when it is one attack', async () => {
		const single = { ...volley, attacks: [beam(14, 7, 4)], total: 11 };
		const screen = await render(RollRow, { model: single, layout: ROLL_LAYOUT.boxes });
		await expect.element(screen.getByText('Attack 1')).not.toBeInTheDocument();
		await expect.element(screen.getByText('2 attacks')).not.toBeInTheDocument();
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
