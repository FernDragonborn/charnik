import { describe, it, expect, beforeAll } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import TableRequestLine from './TableRequestLine.svelte';
import { startI18n, locale, waitLocale } from '#lib/i18n/index.ts';
import { TABLE_REQUEST } from '#lib/table-link/types.ts';

beforeAll(async () => {
	await startI18n('en');
	void locale.set('en');
	await waitLocale();
});

/* the prompt names the row Accept puts on — the character's own edition and sources — not the
 * first row of that id in the graph. */
describe('TableRequestLine (browser)', () => {
	it('names a requested state as the open sheet would put it on', async () => {
		await render(TableRequestLine, {
			request: { kind: TABLE_REQUEST.effect, id: 'blessed' },
			sheetState: (id: string) => (id === 'blessed' ? 'Blessed (2024)' : undefined),
		});
		await expect.element(page.getByText(/Blessed \(2024\)/)).toBeInTheDocument();
	});
});
