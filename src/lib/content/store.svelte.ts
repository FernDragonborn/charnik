/*
 * Reactive content-graph store. Everything that derives from content (compendium lists, the
 * search indexes) reads `content.graph` and keys its recompute on `content.guid`. The guid is
 * a fresh GUID per graph state — NOT a local counter — because content is shared/imported
 * between standalone instances, where a per-instance counter would collide (see
 * charnik-guid-not-counter). Future triggers (file-watcher, homebrew write, manual refresh)
 * call `reloadContent()`; that's the whole rebuild mechanism.
 */
import { getContentGraph, resetContentGraph } from './provider';
import { resetUserStorage } from '#lib/storage/provider.ts';
import { initSourceConfig } from './sources.svelte';
import { initPackConfig } from './packs.svelte';
import type { ContentGraph } from './loader';

class ContentStore {
	/** Raw: a graph is never edited in place, only replaced by the next load. A deep `$state` would
	 *  hand out every row and its columns as proxies, and each read of a column in a pass over all
	 *  the rows would make a signal — most of what the first load of a page took. */
	graph = $state.raw<ContentGraph | null>(null);
	guid = $state('');
	/** A load failure is recorded here (not thrown) so the loading screen can SHOW it instead of
	 *  hanging forever on "Loading content…" — the only way to diagnose a broken content bundle on an
	 *  installed app. */
	error = $state<string | null>(null);
}
export const content = new ContentStore();

/** Load the graph into the store: on success rotate the guid + clear the error; on failure record it
 *  and drop the rejected cache so a retry can re-run. Shared by the initial load + reload. */
async function loadGraphIntoStore(): Promise<void> {
	try {
		content.graph = await getContentGraph();
		content.guid = crypto.randomUUID();
		content.error = null;
	} catch (e) {
		content.error = e instanceof Error ? (e.stack ?? e.message) : String(e);
		resetContentGraph();
	}
}

/** Load the graph once into the store (no-op if already loaded). Loads the browse-config from its
 *  file FIRST (ARCH-2), so source/collision filtering is ready before anything derives. */
export async function loadContentStore(): Promise<ContentGraph | null> {
	if (!content.graph) {
		await initSourceConfig();
		await initPackConfig(); // the pack registry lives beside it, and settings read it immediately
		await loadGraphIntoStore();
	}
	return content.graph;
}

/** Drop the cache, reload, and rotate the guid → all derived state recomputes with no page reload.
 *  `remount` also drops the storage instance so a changed data folder is re-resolved. */
export async function reloadContent(
	opts: { remount?: boolean } = {},
): Promise<ContentGraph | null> {
	if (opts.remount) {
		resetUserStorage();
		await initSourceConfig(); // the browse-config lives in the (now new) data folder
		await initPackConfig(); // …and so does the pack registry
	}
	resetContentGraph();
	await loadGraphIntoStore();
	return content.graph;
}
