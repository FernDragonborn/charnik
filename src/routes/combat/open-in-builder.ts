import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { saveCharacterToStore } from '#lib/character/store.svelte.ts';
import type { Character } from '#lib/character/schema.ts';

/** Into the builder on this character — to add a level, or at the cap to change what it is. Saved
 *  first, so a character never written yet (the demo) is there for the builder to load. */
export async function openInBuilder(c: Character, mode: 'levelup' | 'edit'): Promise<void> {
	await saveCharacterToStore(c);
	await goto(resolve(`build?${mode}=${c.id}`));
}
