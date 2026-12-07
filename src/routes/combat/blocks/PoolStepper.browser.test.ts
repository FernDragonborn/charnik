import '#lib/styles/app.css';
import { beforeAll, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { pipClick } from '#lib/combat/roll.ts';
import { startI18n } from '#lib/i18n/index.ts';
import PoolStepper from './PoolStepper.svelte';

beforeAll(async () => {
	await startI18n('en');
});

describe('PoolStepper', () => {
	it('hands the pip row its own indices: one spent, one regained, all restored', async () => {
		const full = 4;
		let spent = 2;
		const screen = await render(PoolStepper, {
			name: '1st',
			left: full - spent,
			full,
			restorable: true,
			onpip: (index: number) => (spent = pipClick(spent, index, full)),
		});
		await screen.getByRole('button', { name: 'Spend one 1st' }).click();
		expect(spent).toBe(3);
		spent = 2;
		await screen.getByRole('button', { name: 'Regain one 1st' }).click();
		expect(spent).toBe(1);
		spent = 2;
		await screen.getByRole('button', { name: 'Restore every 1st' }).click();
		expect(spent).toBe(0);
	});

	it('cannot spend an empty pool or regain or restore a full one', async () => {
		const empty = await render(PoolStepper, { name: 'Rage', left: 0, full: 2, onpip: () => {} });
		await expect.element(empty.getByRole('button', { name: 'Spend one Rage' })).toBeDisabled();
		const whole = await render(PoolStepper, {
			name: 'Ki',
			left: 3,
			full: 3,
			restorable: true,
			onpip: () => {},
		});
		await expect.element(whole.getByRole('button', { name: 'Regain one Ki' })).toBeDisabled();
		await expect.element(whole.getByRole('button', { name: 'Restore every Ki' })).toBeDisabled();
	});
});
