/*
 * Characters as a file the player keeps (audit-ui C6). On the web the saves live in the browser's
 * storage, with no folder to copy, so this is the only way they leave it — and the way back in.
 * A file holds an array of saves exactly as they are written; one bare save reads as well.
 * A portrait is a file beside the save, not in it, so it does not travel.
 */
import type { Storage } from '../storage/types';
import {
	listCharacters,
	loadCharacter,
	readSavedCharacter,
	saveCharacter,
	uniqueCharacterId,
	SAVE_MODE,
} from './repository';
import type { Character } from './schema';

/** Every character that reads, as one file's text. One that does not read stays on disk, untouched. */
export async function exportCharacters(storage: Storage): Promise<{ text: string; count: number }> {
	const saved: Character[] = [];
	for (const entry of await listCharacters(storage)) {
		const res = await loadCharacter(storage, entry.id);
		if (res.ok && res.character) saved.push(res.character);
	}
	return { text: JSON.stringify(saved, null, '\t'), count: saved.length };
}

/** What an import brought in, and what it refused with the reason the save gave. */
export interface ImportOutcome {
	imported: string[];
	refused: string[];
}

/** Each save in the file becomes a NEW character beside the ones there: an import never writes over
 *  a character, even one that came from the same file. */
export async function importCharacters(storage: Storage, text: string): Promise<ImportOutcome> {
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch (e) {
		return { imported: [], refused: [(e as Error).message] };
	}
	const outcome: ImportOutcome = { imported: [], refused: [] };
	for (const item of Array.isArray(data) ? data : [data]) {
		const res = readSavedCharacter(JSON.stringify(item));
		if (!res.ok || !res.character) {
			outcome.refused.push(res.error ?? '');
			continue;
		}
		const { photo: _notInTheFile, ...build } = res.character.build;
		const id = await uniqueCharacterId(storage, res.character.id);
		await saveCharacter(storage, { ...res.character, id, build }, SAVE_MODE.overwrite);
		outcome.imported.push(build.name);
	}
	return outcome;
}
