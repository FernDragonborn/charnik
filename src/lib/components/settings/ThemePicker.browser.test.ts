import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import { startI18n, locale, waitLocale } from '#lib/i18n/index.ts';
import { app } from '#lib/stores/app.svelte.ts';
import { DEFAULT_THEME_CHOICE, THEME_MODE } from '#lib/styles/theme-choice.ts';
import type { CustomTheme } from '#lib/styles/customThemes.ts';
import ThemePicker from './ThemePicker.svelte';

const latte: CustomTheme = { id: 'latte', name: 'Latte', kind: 'light', tokens: {} };
const mocha: CustomTheme = { id: 'mocha', name: 'Mocha', kind: 'dark', tokens: {} };
const acts = {
	onclone: vi.fn(),
	onedit: vi.fn(),
	onduplicate: vi.fn(),
	onexport: vi.fn(),
	ondelete: vi.fn(),
};

beforeAll(async () => {
	await startI18n('en');
	void locale.set('en');
	await waitLocale();
});

afterEach(() => {
	app.customThemes = [];
	Object.assign(app, DEFAULT_THEME_CHOICE);
	vi.clearAllMocks();
});

describe('the theme picker', () => {
	it('keeps a pick per kind, and each group walks by its own arrows', async () => {
		app.customThemes = [latte, mocha];
		app.themeMode = THEME_MODE.dark;
		await render(ThemePicker, acts);
		expect(page.getByRole('radiogroup').elements()).toHaveLength(2);

		await page.getByRole('radio', { name: 'Mocha' }).click();
		expect([app.darkTheme, app.lightTheme, app.themeMode]).toEqual(['mocha', 'light', 'dark']);

		await userEvent.keyboard('{ArrowUp}');
		expect(app.darkTheme).toBe('dark');
		expect(app.lightTheme).toBe('light');
	});

	it('says which half a family does not have', async () => {
		app.customThemes = [mocha];
		await render(ThemePicker, acts);
		await expect.element(page.getByText('dark only')).toBeVisible();
	});

	it('a theme’s acts are in its menu, not on the card', async () => {
		app.customThemes = [latte];
		await render(ThemePicker, acts);
		await expect.element(page.getByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
		await page.getByLabelText('What to do with Latte').click();
		await page.getByRole('button', { name: 'Delete' }).click();
		expect(acts.ondelete).toHaveBeenCalledWith(latte);
		expect(app.lightTheme).toBe('light');
	});
});
