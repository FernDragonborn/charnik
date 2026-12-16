/*
 * CH10 verification — the roster CRUD store, driven over the real repository + a (fake) IndexedDB.
 * Asserts the observable behaviour of the shared `characters` store: save/open/remove keep the
 * roster + active + guid consistent. Behavioural, not shape-coupled.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import {
	characters,
	loadRoster,
	saveCharacterToStore,
	openCharacter,
	removeCharacter,
	ensureActiveCharacter,
	recreateDemoCharacter,
	saveBuildToStore,
	resolveConflict,
	settleOutsideChange,
	CONFLICT_CHOICE,
} from './store.svelte';
import { loadCharacter } from './repository';
import { newCharacter } from './schema';
import { getUserStorage } from '#lib/storage/provider.ts';
import { DEMO_ID } from '#lib/demo/sheet.ts';

// mirrors the internal marker path in store.svelte.ts (not exported — the persistent "demo already
// seeded once" flag). Tests drop it to simulate a pristine first run.
const DEMO_SEEDED_MARKER = 'demo-seeded.json';

// each test starts from an empty roster (the store is a shared singleton + IndexedDB persists)
beforeEach(async () => {
	await loadRoster(); // may seed the demo on the very first run
	for (const e of [...characters.roster]) await removeCharacter(e.id);
	characters.active = null;
	characters.conflict = null;
});

describe('character store · roster CRUD (CH10)', () => {
	it('save adds to the roster and rotates the guid', async () => {
		const before = characters.guid;
		await saveCharacterToStore(newCharacter('valen', 'Valen', '5.5e'));
		expect(characters.roster.map((e) => e.id)).toContain('valen');
		expect(characters.guid).not.toBe(before);
	});

	it('open sets the active character; saving the active one refreshes it', async () => {
		await saveCharacterToStore(newCharacter('mira', 'Mira', '5.5e'));
		const opened = await openCharacter('mira');
		expect(opened?.id).toBe('mira');
		expect(characters.active?.id).toBe('mira');

		const edited = { ...characters.active! };
		edited.build.name = 'Mira the Bold';
		await saveCharacterToStore(edited);
		expect(characters.active?.build.name).toBe('Mira the Bold'); // active kept in sync
	});

	it('remove deletes from the roster and clears active when it was the active one', async () => {
		await saveCharacterToStore(newCharacter('gone', 'Gone', '5.5e'));
		await openCharacter('gone');
		expect(characters.active?.id).toBe('gone');
		await removeCharacter('gone');
		expect(characters.roster.map((e) => e.id)).not.toContain('gone');
		expect(characters.active).toBeNull();
	});

	it('removing a NON-active character leaves the active one intact', async () => {
		await saveCharacterToStore(newCharacter('keep', 'Keep', '5.5e'));
		await saveCharacterToStore(newCharacter('drop', 'Drop', '5.5e'));
		await openCharacter('keep');
		await removeCharacter('drop');
		expect(characters.active?.id).toBe('keep');
		expect(characters.roster.map((e) => e.id)).toEqual(['keep']);
	});
});

describe('character store · demo seed-once lifecycle', () => {
	it('seeds the demo on the FIRST run (no marker), and records the marker', async () => {
		const s = getUserStorage();
		// simulate a pristine first run: drop the marker + any characters
		await s.remove(DEMO_SEEDED_MARKER).catch(() => {});
		for (const e of [...characters.roster]) await removeCharacter(e.id);
		await loadRoster();
		expect(characters.roster.map((e) => e.id)).toContain(DEMO_ID);
		expect(await s.exists(DEMO_SEEDED_MARKER)).toBe(true);
	});

	it('the roster and the active character loading at once seed the demo once, without a conflict', async () => {
		const s = getUserStorage();
		await s.remove(DEMO_SEEDED_MARKER).catch(() => {});
		for (const e of [...characters.roster]) await removeCharacter(e.id);
		// the first page asks for both together; a second save of a fresh demo was refused as a conflict
		await Promise.all([loadRoster(), ensureActiveCharacter()]);
		expect(characters.roster.map((e) => e.id)).toContain(DEMO_ID);
		expect(characters.active?.id).toBe(DEMO_ID);
	});

	it('a played demo in a folder that lost its marker is kept, not overwritten', async () => {
		const s = getUserStorage();
		const demo = await recreateDemoCharacter();
		await saveCharacterToStore({ ...demo, build: { ...demo.build, name: 'Played' } });
		await s.remove(DEMO_SEEDED_MARKER);
		await loadRoster(); // a fresh rev-0 demo here was a CharacterConflictError
		const loaded = await loadCharacter(s, DEMO_ID);
		expect(loaded.ok && loaded.character?.build.name).toBe('Played');
		expect(await s.exists(DEMO_SEEDED_MARKER)).toBe(true);
	});

	it('deleting the demo does NOT resurrect it, and an empty roster yields no active character', async () => {
		await recreateDemoCharacter(); // demo present + marker set + active = demo
		await removeCharacter(DEMO_ID); // also clears active (it was the demo)
		// neither a roster reload nor ensureActiveCharacter brings the demo back
		await loadRoster();
		expect(characters.roster.map((e) => e.id)).not.toContain(DEMO_ID);
		const active = await ensureActiveCharacter();
		expect(active).toBeNull();
		expect(characters.roster.map((e) => e.id)).not.toContain(DEMO_ID);
	});

	it('with the demo gone, ensureActiveCharacter opens the first OWN character', async () => {
		// beforeEach leaves an empty roster with the marker set (no demo)
		await saveCharacterToStore(newCharacter('mira', 'Mira', '5.5e'));
		characters.active = null;
		const active = await ensureActiveCharacter();
		expect(active?.id).toBe('mira'); // the user's own character, NOT a resurrected demo
	});

	it('Restore demo re-seeds it and makes it active', async () => {
		// beforeEach already left active null; recreate must set it to the demo
		const demo = await recreateDemoCharacter();
		expect(demo.id).toBe(DEMO_ID);
		expect(characters.roster.map((e) => e.id)).toContain(DEMO_ID);
		expect(characters.active?.id).toBe(DEMO_ID);
	});
});

describe('character store · a file changed outside the app (CHARACTER-WRITER)', () => {
	const FILE = 'characters/mira/character.json';
	/** Mira open with 7 hit points on screen, and a hand edit on disk that named her "Edited". */
	async function conflicted() {
		await saveCharacterToStore(newCharacter('mira', 'Mira', '5.5e'));
		const mine = (await openCharacter('mira'))!;
		const s = getUserStorage();
		await s.write(FILE, (await s.read(FILE)).replace('"Mira"', '"Edited"'));
		mine.play.hp.current = 7;
		await expect(saveCharacterToStore(mine)).rejects.toThrow(/changed on disk/);
		return mine;
	}
	const onDisk = async (id: string) => (await loadCharacter(getUserStorage(), id)).character;

	it('a refused save opens the question, holding both states', async () => {
		await conflicted();
		expect(characters.conflict?.mine.play.hp.current).toBe(7);
		expect(characters.conflict?.file.character?.build.name).toBe('Edited');
		expect((await onDisk('mira'))?.build.name).toBe('Edited'); // nothing was written
	});

	it('"mine" writes the state on screen over the file', async () => {
		const mine = await conflicted();
		await resolveConflict(CONFLICT_CHOICE.mine);
		expect(characters.conflict).toBeNull();
		expect((await onDisk('mira'))?.build.name).toBe('Mira');
		expect((await onDisk('mira'))?.play.hp.current).toBe(7);
		mine.play.hp.current = 6; // and the copy on screen is writable again
		await saveCharacterToStore(mine);
		expect((await onDisk('mira'))?.play.hp.current).toBe(6);
	});

	it('"file" takes the file into the SAME object the views hold', async () => {
		const mine = await conflicted();
		await resolveConflict(CONFLICT_CHOICE.file);
		expect(characters.active).toBe(mine);
		expect(mine.build.name).toBe('Edited');
		expect(mine.play.hp.current).toBe(0);
		expect(characters.roster.map((e) => e.name)).toEqual(['Edited']);
		await saveCharacterToStore(mine); // adopted, so the next save is not refused
	});

	it('"copy" keeps both: the file untouched, the screen saved as a new character and left open', async () => {
		const mine = await conflicted();
		await resolveConflict(CONFLICT_CHOICE.copy);
		expect((await onDisk('mira'))?.build.name).toBe('Edited');
		expect(mine.id).not.toBe('mira');
		expect(characters.active).toBe(mine);
		expect((await onDisk(mine.id))?.play.hp.current).toBe(7);
		expect(characters.roster).toHaveLength(2);
		// a second character, not the first one twice
		expect((await onDisk(mine.id))?.uid).not.toBe((await onDisk('mira'))?.uid);
	});

	it('a file changed outside while nothing changed here is taken quietly, and saves go on', async () => {
		await saveCharacterToStore(newCharacter('mira', 'Mira', '5.5e'));
		const open = (await openCharacter('mira'))!;
		const s = getUserStorage();
		await s.write(FILE, (await s.read(FILE)).replace('"Mira"', '"Synced"'));
		await settleOutsideChange(open);
		expect(characters.conflict).toBeNull();
		expect(characters.active).toBe(open); // the same object the views hold
		expect(open.build.name).toBe('Synced');
		expect(characters.roster.map((e) => e.name)).toEqual(['Synced']);
		// what makes the sheet editable again: the next save is not refused
		open.play.hp.current = 5;
		await saveCharacterToStore(open);
		expect((await onDisk('mira'))?.play.hp.current).toBe(5);
		expect((await onDisk('mira'))?.build.name).toBe('Synced');
	});

	it('a file changed outside while the screen changed too is asked about', async () => {
		await saveCharacterToStore(newCharacter('mira', 'Mira', '5.5e'));
		const open = (await openCharacter('mira'))!;
		const s = getUserStorage();
		await s.write(FILE, (await s.read(FILE)).replace('"Mira"', '"Synced"'));
		open.play.hp.current = 3; // not written yet
		await settleOutsideChange(open);
		expect(characters.conflict?.mine.play.hp.current).toBe(3);
		expect(open.build.name).toBe('Mira');
	});

	it("the builder's save leaves the open character and its play alone", async () => {
		await saveCharacterToStore(newCharacter('mira', 'Mira', '5.5e'));
		const open = (await openCharacter('mira'))!;
		const inBuilder = (await loadCharacter(getUserStorage(), 'mira')).character!;
		open.play.hp.current = 4;
		await saveCharacterToStore(open);
		inBuilder.build.name = 'Mira the Levelled';
		expect(await saveBuildToStore(inBuilder)).toBe(true);
		expect(characters.active).toBe(open);
		expect((await onDisk('mira'))?.play.hp.current).toBe(4);
		expect(characters.roster.map((e) => e.name)).toEqual(['Mira the Levelled']);
	});
});
