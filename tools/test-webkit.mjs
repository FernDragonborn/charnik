/* The component tests in WebKit alone. A script, because Windows and a POSIX shell set an environment
 * variable in two different ways. Arguments go on to vitest: `pnpm test:webkit keepFocus`. */
import { spawnSync } from 'node:child_process';

const { status } = spawnSync(
	process.execPath,
	[
		'node_modules/vitest/vitest.mjs',
		'run',
		'--project',
		'browser (webkit)',
		...process.argv.slice(2),
	],
	{ stdio: 'inherit', env: { ...process.env, CHARNIK_WEBKIT: '1' } },
);
process.exit(status ?? 1);
