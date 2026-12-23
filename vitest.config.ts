import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { playwright } from '@vitest/browser-playwright';
import { fileURLToPath } from 'node:url';

// Two test projects share one plugin + alias setup:
//  - `node`: pure-TS core/content/character/storage + the rune view-models (imported and driven
//    directly — the svelte plugin compiles their `$state`/`$derived`). No DOM.
//  - `browser`: `*.browser.test.ts` mount real Svelte COMPONENTS in headless Chromium, and in
//    WebKit where asked (Playwright),
//    to assert rendered DOM + interactions — node can't do that.
// The SvelteKit `$app/*` virtual modules don't exist outside a Kit build, so stub them.
// `#lib/*` resolves through package.json `imports`, as in the app; only `$app/*` needs a stand-in.
const alias = {
	'$app/env/public': fileURLToPath(
		new URL('./src/test-support/app-env-public.ts', import.meta.url),
	),
	'$app/env': fileURLToPath(new URL('./src/test-support/app-env.ts', import.meta.url)),
	'$app/paths': fileURLToPath(new URL('./src/test-support/app-paths.ts', import.meta.url)),
	'$app/navigation': fileURLToPath(
		new URL('./src/test-support/app-navigation.ts', import.meta.url),
	),
	'$app/state': fileURLToPath(new URL('./src/test-support/app-state.ts', import.meta.url)),
};

// WebKit is the engine of the macOS and Linux apps and of Safari, and it differs where a component
// leans on focus, `focusout` or `position: sticky`. CI always runs it; a local run asks for it
// (`pnpm test:webkit`), because Playwright's build needs libraries not every Linux has.
const inWebKit = !!process.env.CI || !!process.env.CHARNIK_WEBKIT;

export default defineConfig({
	plugins: [svelte({ compilerOptions: { runes: true } })],
	resolve: { alias },
	test: {
		// half the cores, so a run leaves the machine usable for whoever is at it; a CI runner has nobody
		...(process.env.CI ? {} : { maxWorkers: '50%' }),
		projects: [
			{
				extends: true,
				test: {
					name: 'node',
					include: ['src/**/*.{test,spec}.ts', 'tests/**/*.{test,spec}.ts'],
					exclude: ['src/**/*.browser.{test,spec}.ts'],
					environment: 'node',
					// Node 25 and later have a working `sessionStorage` of their own, one for a whole file: what
					// one test kept for the page after it, the next test's store would read back
					execArgv: ['--no-experimental-webstorage'],
				},
			},
			{
				extends: true,
				test: {
					name: 'browser',
					include: ['src/**/*.browser.{test,spec}.ts'],
					browser: {
						enabled: true,
						provider: playwright(),
						headless: true,
						instances: [
							{ browser: 'chromium' },
							...(inWebKit ? [{ browser: 'webkit' as const }] : []),
						],
					},
				},
			},
		],
	},
});
