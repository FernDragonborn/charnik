/*
 * Characters as a file the player keeps. On the web the saves live in the browser's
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

/** What a file holds, read before anything is written: the saves in it, how many of them are already
 *  here (by id), and each entry that is not a save, with the reason it gave. */
export interface ImportPreview {
	saves: Character[];
	alreadyHere: number;
	refused: string[];
}

/** What an import brought in, and what it refused with the reason the save gave. */
export interface ImportOutcome {
	imported: string[];
	refused: string[];
}

export async function readImport(storage: Storage, text: string): Promise<ImportPreview> {
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch (e) {
		return { saves: [], alreadyHere: 0, refused: [(e as Error).message] };
	}
	const here = new Set((await listCharacters(storage)).map((entry) => entry.id));
	const preview: ImportPreview = { saves: [], alreadyHere: 0, refused: [] };
	for (const item of Array.isArray(data) ? data : [data]) {
		const res = readSavedCharacter(JSON.stringify(item));
		if (!res.ok || !res.character) {
			preview.refused.push(res.error ?? '');
			continue;
		}
		preview.saves.push(res.character);
		if (here.has(res.character.id)) preview.alreadyHere++;
	}
	return preview;
}

/** Each save becomes a NEW character beside the ones there: an import never writes over a
 *  character, even one that came from the same file. */
export async function writeImport(
	storage: Storage,
	saves: readonly Character[],
): Promise<string[]> {
	const imported: string[] = [];
	for (const save of saves) {
		const { photo: _notInTheFile, ...build } = save.build;
		const id = await uniqueCharacterId(storage, save.id);
		// a new uid too: the file's own would make the import the same character as the one it came from
		await saveCharacter(
			storage,
			{ ...save, id, uid: crypto.randomUUID(), build },
			SAVE_MODE.overwrite,
		);
		imported.push(build.name);
	}
	return imported;
}

export async function importCharacters(storage: Storage, text: string): Promise<ImportOutcome> {
	const { saves, refused } = await readImport(storage, text);
	return { imported: await writeImport(storage, saves), refused };
}
