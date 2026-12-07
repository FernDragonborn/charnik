import '#lib/styles/app.css';
import { beforeAll, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { startI18n } from '#lib/i18n/index.ts';
import NoteLines from './NoteLines.svelte';

beforeAll(async () => {
	await startI18n('en');
});

describe('NoteLines', () => {
	it('adds a typed line under the last one, ignores a blank one, and edits the whole text', async () => {
		const props = $state({ heading: 'Notes', value: 'Met Ilva\n\n', empty: 'Nothing yet' });
		const screen = await render(NoteLines, props);
		const field = screen.getByRole('textbox', { name: 'Add a line…' });
		await userEvent.fill(field.element(), 'Owe the ferryman');
		await userEvent.keyboard('{Enter}');
		expect(props.value).toBe('Met Ilva\nOwe the ferryman');
		await userEvent.keyboard('   {Enter}');
		expect(props.value).toBe('Met Ilva\nOwe the ferryman');
		expect(
			screen
				.getByRole('listitem')
				.elements()
				.map((li) => li.textContent),
		).toEqual(['Met Ilva', 'Owe the ferryman']);
		await screen.getByRole('button', { name: 'Edit' }).click();
		const whole = screen.getByRole('textbox', { name: 'Notes' });
		await expect.element(whole).toHaveValue('Met Ilva\nOwe the ferryman');
	});
});
