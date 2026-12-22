/*
 * A character edit still waiting on the autosave when the page goes away. The desktop puts a copy
 * aside with every edit, since the system may end the app without asking the page. The web does it
 * as the page unloads: a write begun then does not outlive it — the save reads the file before it
 * writes, and those IndexedDB requests never answer — so the copy goes to localStorage, the one
 * store a page can write synchronously. The next start writes it through the checked save. A copy
 * whose own save did land is one rev behind the file by then and is refused, which is the right
 * answer: the file already holds it. One copy, kept for one start at most.
 */
import type { Storage } from '#lib/storage/types.ts';
import { logger } from '#lib/diag/logger.ts';
import { errText } from '#lib/util/format.ts';
import { readStored, writeStored } from '#lib/util/persist.ts';
import { CharacterConflictError, loadCharacter, SAVE_MODE, saveCharacter } from './repository';
import { characterSchema, type Character } from './schema';

const LEFT_UNSAVED_KEY = 'charnik:left-unsaved';

/** Keep `character` where a page about to go away can still write it. */
export function putAsideUnsaved(character: Character): void {
	writeStored(LEFT_UNSAVED_KEY, character);
}

/** The save it stood in for landed: nothing is left to write back. */
export function forgetUnsaved(): void {
	if (typeof localStorage !== 'undefined') localStorage.removeItem(LEFT_UNSAVED_KEY);
}

/** Write back what the last page put aside, before anything reads the characters. */
export async function writeBackLeftUnsaved(storage: Storage): Promise<void> {
	const stashed = readStored<unknown>(LEFT_UNSAVED_KEY);
	if (stashed === null) return;
	forgetUnsaved();
	const parsed = characterSchema.safeParse(stashed);
	if (!parsed.success) {
		logger.warn('character: a copy put aside on leaving does not read as a character');
		return;
	}
	const character = parsed.data;
	// a character deleted since is not brought back by an edit made before the delete
	if (!(await loadCharacter(storage, character.id)).ok) return;
	try {
		await saveCharacter(storage, character, SAVE_MODE.checked);
		logger.info('character: wrote back an edit the last page left unsaved', { id: character.id });
	} catch (e) {
		if (e instanceof CharacterConflictError) return; // its own save landed after all
		logger.warn('character: an edit left unsaved could not be written back', {
			error: errText(e),
		});
	}
}
