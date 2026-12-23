/*
 * What is on disk under `content/`, and what the app is allowed to write there.
 *
 * A LEAF module on purpose: it knows about Storage, hashes and reserved names, and about nothing
 * above itself. These two questions are asked from opposite ends of the app — the desktop seed and
 * the graph loader (`provider.ts`) on one side, the pack diff/installer (`remote/*`) on the other
 * — and in `provider.ts` they would make the second group import the orchestrator that imports it:
 * `provider → remote/install → remote/diff → provider` is a cycle.
 */
import type { Storage } from '#lib/storage/types.ts';
import { HASH_STATE, parseContentDirectives } from './meta';
import { fileHashState } from './hash';
import { isReservedPackName } from './packs.svelte';

/** Where content packs live. Each direct SUBFOLDER is one pack. */
export const CONTENT_DIR = 'content';

/** `content/srd-2024` → `srd-2024`: the folder IS the pack, so its name is its last segment. */
export const packNameOf = (root: string): string => root.slice(root.lastIndexOf('/') + 1);

/**
 * Every installed content pack, discovered by SCANNING `content/` — a pack is a folder, so the
 * folder listing is the file list and there is no index to keep in sync (docs/internals/content.md ▸ No manifests).
 * The shipped SRD is just the pack the app happens to bundle. Excludes the writable homebrew root
 * (loaded separately as the user's own source).
 *
 * Sorted only so the scan is deterministic — nothing downstream is allowed to MEAN anything by the
 * order. The fold is order-independent by construction (`rules/pipeline.ts`), a character filters
 * to its own edition, and the compendium list sorts by name itself. An exact `type:source:id`
 * clash is first-wins, but that can only happen inside a single source, so pack order can't decide
 * it.
 */
export async function discoverContentRoots(storage: Storage): Promise<string[]> {
	let entries;
	try {
		entries = await storage.list(CONTENT_DIR);
	} catch (e) {
		// A missing `content/` (fresh install, before the seed) is legitimately "nothing installed".
		// PRESENT BUT UNREADABLE IS NOT: `[]` there reads as "the user deleted every pack", and
		// `forgetUninstalledPacks` would act on it and wipe the registry — pins and repo URLs with it.
		// One transient listing failure must not be able to do that, so it fails loudly instead
		// (the content store turns a throw into the diagnosable error screen).
		if (await storage.exists(CONTENT_DIR).catch(() => false)) throw e;
		return [];
	}
	return entries
		.filter((e) => e.isDir && !isReservedPackName(e.name))
		.map((e) => e.path)
		.sort();
}

/**
 * May the app overwrite this file, or is it the user's now? The one rule behind the shipped
 * re-seed and a pack update alike.
 *
 * A file is the user's when its body does not match its own `#content-hash`: the app re-stamps
 * every edit it makes itself, so a mismatch is an edit from outside. It is equally the user's when
 * it carries no hash at all, as a file they dropped into a pack folder does: what cannot be
 * verified must not be overwritten.
 *
 * One exception, by path: a pack's `plugins/` subtree is always overwritable. Its files cannot
 * carry a hash (`main.js` has no header, and the `plugin.json` schema rejects unknown keys), so
 * protecting them would freeze every pack-shipped plugin at its first version. Nothing unapproved
 * can run because of it: new bytes void the plugin's consent (plugins.md §6.3). A plugin edited by
 * hand belongs in `<dataDir>/plugins/<ns>/`, which wins the namespace.
 */
export async function isProtectedFromOverwrite(store: Storage, path: string): Promise<boolean> {
	try {
		return isProtectedText(path, await store.read(path));
	} catch {
		return false; // unreadable — there is nothing here to preserve
	}
}

/** The same question asked of bytes already in hand — for a caller that has just read the file for
 *  another reason (the diff hashes it) and must not read it a second time to ask this. */
export async function isProtectedText(path: string, text: string): Promise<boolean> {
	if (path.includes('/plugins/')) return false;
	// Adoption is its own fact: a re-stamp makes an adopted edit hash clean again, and that must not
	// make it replaceable.
	if (parseContentDirectives(text).directives.has('adopted')) return true;
	return (await fileHashState(text)) !== HASH_STATE.match;
}
