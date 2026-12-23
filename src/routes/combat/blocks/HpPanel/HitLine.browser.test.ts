import { beforeAll, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import '#lib/styles/app.css';
import { startI18n } from '#lib/i18n/index.ts';
import { newCharacter } from '#lib/character/schema.ts';
import { makeTempContentRoot } from '../../../../test-support/fixtures';
import { combat } from '../../combat-view-model.svelte';
import HitLine from './HitLine.svelte';

beforeAll(async () => {
	await startI18n('en');
	combat.graph = await makeTempContentRoot({});
	combat.character = newCharacter('hit', 'Hit', '5e');
});

/* The menu closes when the focus leaves the line, and WebKit focuses no pressed button: a press
   that lets the field blur would close the menu and its own click open it again. */
it('opens and closes the damage types from their own button', async () => {
	await render(HitLine);
	const button = document.querySelector('.hit-type') as Element;
	const menus = () => document.querySelectorAll('.hit-menu').length;
	await userEvent.click(button);
	expect(menus()).toBe(1);
	await userEvent.click(button);
	expect(menus()).toBe(0);
	await userEvent.click(button);
	expect(menus()).toBe(1);
});
