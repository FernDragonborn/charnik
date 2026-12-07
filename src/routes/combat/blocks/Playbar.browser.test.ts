import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { tick } from 'svelte';
import { startI18n } from '#lib/i18n/index.ts';
import { newCharacter } from '#lib/character/schema.ts';
import { REQUESTED_ROLL, TABLE_REQUEST } from '#lib/table-link/types.ts';
import { makeTempContentRoot } from '../../../test-support/fixtures';
import { table } from '../../table/table-view-model.svelte';
import { combat } from '../combat-view-model.svelte';
import CombatMenus from '../CombatMenus.svelte';
import Playbar from './Playbar.svelte';

/*
 * A GM's request on a phone (P11, P12): it waits in the last-roll strip, under the thumb, with its
 * accept and the count of what waits; the count opens the queue, where every request has every
 * answer. No dialog is raised over the sheet.
 */
beforeAll(async () => {
	await startI18n('en');
	combat.graph = await makeTempContentRoot({});
});
afterEach(() => table.asks.clear());

describe('a request on the phone', () => {
	it('waits in the strip, and its count opens the queue with every answer', async () => {
		combat.character = newCharacter('asked', 'Asked', '5.5e');
		combat.overlay = null;
		await render(Playbar, { phone: true });
		await render(CombatMenus);
		table.asks.queue({
			requestId: 'r-1',
			request: { kind: TABLE_REQUEST.roll, roll: REQUESTED_ROLL.savingThrow, id: 'dex' },
		});
		table.asks.queue({
			requestId: 'r-2',
			request: { kind: TABLE_REQUEST.damage, amount: 12, type: null },
		});
		await tick();

		expect(table.asks.playbarHolds).toBe(true);
		const strip = document.querySelector<HTMLElement>('.phone-request');
		expect(strip?.textContent).toContain('GM asks');
		const buttons = [...(strip?.querySelectorAll('button') ?? [])].map((b) => b.textContent.trim());
		expect(buttons).toEqual(['2', 'Roll']);

		strip?.querySelector<HTMLButtonElement>('.phone-request-count')?.click();
		await tick();
		const queue = document.querySelector<HTMLElement>('.log-asked');
		expect(queue?.textContent).toContain('Waiting on you · 2');
		expect(queue?.querySelectorAll('.log-asked-one')).toHaveLength(2);
		expect(
			[...(queue?.querySelectorAll('button') ?? [])].filter(
				(b) => b.textContent.trim() === 'Decline',
			),
		).toHaveLength(2);
	});
});
