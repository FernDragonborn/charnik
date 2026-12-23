/*
 * The web build's offline shell: every file of this deploy is cached under its version, so an
 * installed Charnik opens with no network. The person's data is in IndexedDB, not here; a new
 * deploy takes over once every tab of the old one is closed, or when the player presses Update on
 * the notice that says it is in (`web-update.ts`), which reloads — so a page never meets chunks from
 * a deploy other than its own.
 */
import { self } from '$app/service-worker';
import { assets, immutable, prerendered } from '$app/manifest';
import { version } from '$app/env';
import { TAKE_OVER } from '#lib/web/web-update-message.ts';

// other sites on the same origin keep caches of their own beside this one, so ours go by their name
const CACHE_PREFIX = 'charnik-';
const CACHE = `${CACHE_PREFIX}${version}`;
// the worker is served from the base path, so its scope is where every manifest path starts
const at = (path: string): string =>
	new URL(path.replace(/^\//, ''), self.registration.scope).pathname;
// a dotfile (`.nojekyll`) is for the host, which need not serve it, and one missing file fails the install
const SHELL = [...immutable, ...assets, ...prerendered]
	.filter((entry) => !/(^|\/)\./.test(entry.path))
	.map((entry) => at(entry.path))
	// the runtime's public env module: every page imports it, and no manifest list names it
	.concat(at('_app/env.js'));
const SHELL_SET = new Set(SHELL);

self.addEventListener('install', (event) => {
	event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
});

self.addEventListener('message', (event) => {
	if (event.data === TAKE_OVER) void self.skipWaiting();
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(
					keys
						.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
						.map((key) => caches.delete(key)),
				),
			),
	);
});

self.addEventListener('fetch', (event) => {
	const url = new URL(event.request.url);
	// a pack fetched from GitHub, or anything not this deploy's, is the network's business
	if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
	event.respondWith(answer(event.request, url));
});

async function answer(request: Request, url: URL): Promise<Response> {
	const cache = await caches.open(CACHE);
	if (SHELL_SET.has(url.pathname)) {
		const cached = await cache.match(url.pathname);
		if (cached) return cached;
	}
	try {
		return await fetch(request);
	} catch (e) {
		// offline: a route the build did not prerender still opens, as the SPA fallback would
		const fallback = request.mode === 'navigate' ? await cache.match(at('/')) : undefined;
		if (fallback) return fallback;
		throw e;
	}
}
