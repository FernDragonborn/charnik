import { describe, it, expect, beforeEach } from 'vitest';
import { MemoryStorage } from '../storage/memory';
import { newCharacter } from './schema';
import { loadCharacter, saveCharacter } from './repository';
import { forgetUnsaved, putAsideUnsaved, writeBackLeftUnsaved } from './left-unsaved';

// node has no localStorage; the module only needs its three calls
const kept = new Map<string, string>();
Object.assign(globalThis, {
	localStorage: {
		getItem: (k: string) => kept.get(k) ?? null,
		setItem: (k: string, v: string) => void kept.set(k, v),
		removeItem: (k: string) => void kept.delete(k),
	},
});

async function savedMirt(s: MemoryStorage) {
	await saveCharacter(s, newCharacter('mirt', 'Mirt', '5.5e'));
	const loaded = (await loadCharacter(s, 'mirt')).character;
	if (!loaded) throw new Error('mirt did not load');
	return loaded;
}

describe('an edit left unsaved when the page went away', () => {
	beforeEach(() => kept.clear());

	it('is written on the next start when its save never landed', async () => {
		const s = new MemoryStorage();
		const mirt = await savedMirt(s);
		mirt.play.hp.current = 3;
		putAsideUnsaved(mirt);
		await writeBackLeftUnsaved(s);
		expect((await loadCharacter(s, 'mirt')).character?.play.hp.current).toBe(3);
		expect(kept.size).toBe(0);
	});

	it('is dropped when its own save landed, and a later save is not undone', async () => {
		const s = new MemoryStorage();
		const mirt = await savedMirt(s);
		mirt.play.hp.current = 3;
		putAsideUnsaved(mirt);
		await saveCharacter(s, mirt);
		mirt.play.hp.current = 1;
		await saveCharacter(s, mirt);
		await writeBackLeftUnsaved(s);
		expect((await loadCharacter(s, 'mirt')).character?.play.hp.current).toBe(1);
		expect(kept.size).toBe(0);
	});

	it('does not bring back a character deleted since', async () => {
		const s = new MemoryStorage();
		putAsideUnsaved(newCharacter('gone', 'Gone', '5e'));
		await writeBackLeftUnsaved(s);
		expect((await loadCharacter(s, 'gone')).ok).toBe(false);
	});

	it('leaves nothing to write back once its save landed', async () => {
		const s = new MemoryStorage();
		putAsideUnsaved(await savedMirt(s));
		forgetUnsaved();
		expect(kept.size).toBe(0);
	});
});
