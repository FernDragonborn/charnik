/*
 * Re-stamp a content CSV's `#content-hash` and `updated_at` after a hand edit, in place: only
 * those two header lines change, never a row.
 *
 * The stamping is the app's own `restampText` (src/lib/content/restamp.ts), the function the
 * in-app drift question calls, so a file stamped here and one stamped there are byte-identical and
 * the check at load agrees with both. The file keeps its own BOM and line endings.
 *
 * Usage: pnpm restamp <file.csv> [<file.csv> ...]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { restampText } from '../src/lib/content/restamp';
import { parseContentDirectives } from '../src/lib/content/meta';

const TODAY = new Date().toISOString().slice(0, 10);

const files = process.argv.slice(2);
// A skip is the failure this tool exists to prevent — an unstamped file is one the app will never
// refresh again — so it leaves by the error door rather than reporting success for a no-op.
let skipped = 0;
if (files.length === 0) {
	console.error('usage: tsx tools/restamp.ts <file.csv> [<file.csv> ...]');
	process.exit(1);
}

for (const path of files) {
	const raw = readFileSync(path, 'utf8');
	// The guard is "does this look like a content file", NOT "does it already have a hash": a
	// hand-authored CSV that never got stamped is exactly the file that needs stamping, and under the
	// overwrite guard an unstamped file is one the app will never refresh again. (The in-app path has
	// no such guard — there the file came from the loader, so it IS content by construction.)
	if (parseContentDirectives(raw).directives.size === 0) {
		console.error(`✗ ${path}: no #content-* header — not a content file, skipped`);
		skipped++;
		continue;
	}
	// a hand-edit is a data change, so the declared revision date moves with the hash
	const out = await restampText(raw, { updated_at: TODAY });
	writeFileSync(path, out);
	console.log(`✓ re-stamped ${path} → ${parseContentDirectives(out).directives.get('hash')}`);
}

if (skipped > 0) process.exit(1);
