import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const LIMIT_BYTES = 20_000;

/* Read whole into every agent session, so each line in it is paid for in all of them. */
it('AGENTS.md stays small enough to be read in every session', () => {
	const bytes = readFileSync(new URL('../AGENTS.md', import.meta.url)).byteLength;
	expect(
		bytes,
		'move a rule only some tasks need into its docs/internals/ file, or shorten another',
	).toBeLessThanOrEqual(LIMIT_BYTES);
});
