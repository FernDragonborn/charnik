import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../storage/memory';
import { exportCharacters, importCharacters, readImport } from './character-transfer';
import { listCharacters, loadCharacter, saveCharacter, SAVE_MODE } from './repository';
import { buildCharacter } from '../../test-support/fixtures';

describe('characters as a file the player keeps', () => {
	it('exports every save and imports them back beside the originals, never over them', async () => {
		const storage = new MemoryStorage();
		const hero = buildCharacter({ id: 'hero', name: 'Hero', build: { photo: 'photo.png' } });
		await saveCharacter(storage, hero, SAVE_MODE.overwrite);
		const { text, count } = await exportCharacters(storage);
		expect(count).toBe(1);

		const outcome = await importCharacters(storage, text);
		expect(outcome).toEqual({ imported: ['Hero'], refused: [] });
		const roster = await listCharacters(storage);
		expect(roster.map((r) => r.name)).toEqual(['Hero', 'Hero']);
		expect(new Set(roster.map((r) => r.id)).size).toBe(2);
		// audit-dec-18 P3: an import kept the file's uid, the same character to anything keyed by it
		const uids = await Promise.all(
			roster.map(async (r) => (await loadCharacter(storage, r.id)).character?.uid),
		);
		expect(new Set(uids).size).toBe(2);
	});

	it('reads one bare save, and refuses what is not one with the reason', async () => {
		const storage = new MemoryStorage();
		const one = JSON.stringify(buildCharacter({ id: 'solo', name: 'Solo' }));
		expect((await importCharacters(storage, one)).imported).toEqual(['Solo']);
		const bad = await importCharacters(storage, '{"nope": true}');
		expect(bad.imported).toEqual([]);
		expect(bad.refused).toHaveLength(1);
		expect((await importCharacters(storage, 'not json')).refused).toHaveLength(1);
	});

	it('says what a file holds and how much of it is already here before it writes', async () => {
		const storage = new MemoryStorage();
		await saveCharacter(storage, buildCharacter({ id: 'hero', name: 'Hero' }), SAVE_MODE.overwrite);
		const file = JSON.stringify([
			buildCharacter({ id: 'hero', name: 'Hero' }),
			buildCharacter({ id: 'other', name: 'Other' }),
			{ nope: true },
		]);
		const preview = await readImport(storage, file);
		expect(preview.saves.map((save) => save.build.name)).toEqual(['Hero', 'Other']);
		expect(preview.alreadyHere).toBe(1);
		expect(preview.refused).toHaveLength(1);
		expect(await listCharacters(storage)).toHaveLength(1);
	});
});
