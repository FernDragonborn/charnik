import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import '#lib/styles/app.css';
import { startI18n } from '#lib/i18n/index.ts';
import { newCharacter, SYSTEMS } from '#lib/character/schema.ts';
import { makeTempContentRoot } from '../../../../test-support/fixtures';
import { combat } from '../../combat-view-model.svelte';
import HpActs from './HpActs.svelte';

beforeAll(async () => {
	await startI18n('en');
	combat.graph = await makeTempContentRoot({});
});

/* The act first, then its number in the same place, then the three presses again. */
describe.each(SYSTEMS)('what happened to the hit points · %s', (system) => {
	beforeEach(() => {
		const character = newCharacter('acts', 'Acts', system);
		character.play.hp = { ...character.play.hp, current: 20, max: 40, temp: 0 };
		combat.character = character;
	});
	const hp = () => combat.character?.play.hp;
	const acts = () => document.querySelectorAll('.hp-acts [data-act]').length;

	it('takes a hit typed after one press, and gives the presses back', async () => {
		const screen = await render(HpActs);
		await screen.getByRole('button', { name: 'Damage' }).click();
		expect(acts()).toBe(0);
		await userEvent.keyboard('12{Enter}');
		expect(hp()?.current).toBe(8);
		await expect.poll(acts).toBe(3);
	});

	it('asks healing for a number and for no damage type', async () => {
		const screen = await render(HpActs);
		await screen.getByRole('button', { name: 'Heal' }).click();
		expect(document.querySelector('.hit-type')).toBeNull();
		await userEvent.keyboard('7{Enter}');
		expect(hp()?.current).toBe(27);
	});

	it('sets temporary hit points, and Escape leaves without doing anything', async () => {
		const screen = await render(HpActs);
		await screen.getByRole('button', { name: 'Temp HP' }).click();
		await userEvent.keyboard('9{Escape}');
		expect(hp()?.temp).toBe(0);
		await screen.getByRole('button', { name: 'Temp HP' }).click();
		await userEvent.keyboard('9{Enter}');
		expect(hp()?.temp).toBe(9);
	});
});
