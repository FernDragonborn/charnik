import { beforeAll, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { tick } from 'svelte';
import { startI18n } from '#lib/i18n/index.ts';
import { newCharacter, SYSTEMS } from '#lib/character/schema.ts';
import '#lib/styles/app.css';
import { makeTempContentRoot } from '../../../test-support/fixtures';
import { combat } from '../combat-view-model.svelte';
import Turnbar from './Turnbar.svelte';

/* The arrow beside the movement gives movement back, and says so when there is none to give. */

beforeAll(async () => {
	await startI18n('en');
	combat.graph = await makeTempContentRoot({
		'species_test.csv': [
			'id,systems,source,name_en,size,speed,text_en',
			`walker,"${SYSTEMS.join(',')}",Test,Walker,medium,30,Walks`,
		],
	});
});

const pinned = () => document.querySelector('.provenance-popover.is-pinned')?.textContent ?? null;

describe.each(SYSTEMS)('resetting movement in %s', (system) => {
	it('gives spent movement back without a word, and explains itself when there is none', async () => {
		const character = newCharacter('turn', 'Turn', system);
		character.build.species = 'species:Test:walker';
		combat.character = character;
		const c = combat.character;
		c.play.turn.move = 10;
		c.play.turn.action = 1;
		const bar = await render(Turnbar, { c });
		const reset = bar.getByRole('button', { name: 'Reset movement' });

		await reset.click();
		expect(c.play.turn.move).toBe(0);
		expect(pinned()).toBeNull();

		await tick();
		await reset.click();
		expect(pinned()).toContain('Resets movement only');
		expect(c.play.turn.action).toBe(1);
		await reset.click();
		expect(pinned()).toBeNull();
	});
});
