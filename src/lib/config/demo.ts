/*
 * Demo-build flag. A demo deployment is the hosted GitHub Pages preview or any build with
 * `PUBLIC_DEMO=true`; it saves like any web build and only shows the roster's demo banner. The
 * heuristic: explicit flag, or dev, or a non-root base path (the Pages build serves under
 * `/charnik`) — never the shipped desktop app (base '', not dev, no flag).
 */
import { dev } from '$app/env';
import { BASE_PATH } from '#lib/config/base-path.ts';
import { PUBLIC_DEMO } from '$app/env/public';

/** Show the demo banner: the hosted preview, a `PUBLIC_DEMO=true` build, OR dev (so it can be
 *  previewed while developing). It gates nothing. */
export function isDemo(): boolean {
	return PUBLIC_DEMO === 'true' || dev || BASE_PATH !== '';
}
