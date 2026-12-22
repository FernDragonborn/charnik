import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import { startI18n } from '#lib/i18n/index.ts';
import { ui } from '#lib/stores/ui.svelte.ts';
import CommandPalette from './CommandPalette.svelte';

beforeAll(() => startI18n('en'));

let opener: HTMLButtonElement;
beforeEach(async () => {
	ui.commandPaletteOpen = false;
	opener = document.createElement('button');
	opener.textContent = 'opener';
	document.body.append(opener);
	await render(CommandPalette);
	opener.focus();
});
afterEach(() => opener.remove());

const field = () => document.querySelector('.palette input');

it('takes the focus into its field and gives it back on Escape', async () => {
	await userEvent.keyboard('{Control>}k{/Control}');
	await expect.poll(() => document.activeElement).toBe(field());
	expect(field()).not.toBeNull();
	await userEvent.keyboard('{Escape}');
	await expect.poll(() => document.activeElement).toBe(opener);
});

it('keeps the focus in the field when the other shortcut switches what is searched', async () => {
	await userEvent.keyboard('{Control>}k{/Control}');
	await expect.poll(() => document.activeElement).toBe(field());
	await userEvent.keyboard('{Control>}{Shift>}k{/Shift}{/Control}');
	expect(ui.commandPaletteOpen).toBe(true);
	expect(document.activeElement).toBe(field());
	await userEvent.keyboard('{Escape}');
	await expect.poll(() => document.activeElement).toBe(opener);
});
