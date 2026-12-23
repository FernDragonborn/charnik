/*
 * What only the disk knows about the installed packs: which kept their previous version, and which
 * translated files were set aside. Read from the disk rather than remembered, because both outlive
 * the session that made them. Shared by the list of books and the panel that adds to it.
 */
import { reloadContent } from '#lib/content/store.svelte.ts';
import { rollbackablePacks, translationBackups } from '#lib/content/remote/updates.svelte.ts';
import type { TranslationBackup } from '#lib/content/translation-backups.ts';
import { refreshPlugins } from '#lib/effects/plugin-store.svelte.ts';

export const packsOnDisk = $state<{ rollbackable: string[]; backups: TranslationBackup[] }>({
	rollbackable: [],
	backups: [],
});

export async function readPacksOnDisk(): Promise<void> {
	[packsOnDisk.rollbackable, packsOnDisk.backups] = await Promise.all([
		rollbackablePacks(),
		translationBackups(),
	]);
}

/** Anything that changes what is on disk must be followed by a re-read, or the compendium keeps
 *  showing the old rows until the watcher happens to fire — and a pack carries CODE as well as rows
 *  (`internals/plugins.md` ▸ A pack ships code and data as ONE unit), so without the re-scan its
 *  plugins stay off the review list until the next launch. Discovery only; consent is untouched. */
export async function rereadAfterPackChange(): Promise<void> {
	await reloadContent();
	await refreshPlugins();
	await readPacksOnDisk();
}
