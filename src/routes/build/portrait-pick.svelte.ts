/*
 * The portrait of the character being built: a picked one is held as bytes until the character has a
 * folder, and the file it replaces goes only once the save that stops naming it has landed.
 */
import type { Character } from '#lib/character/schema.ts';
import { removeCharacterPhotos, writeCharacterPhoto } from '#lib/character/portrait-files.ts';
import { downscalePhoto, type PickedPhoto, type PortraitSource } from '#lib/character/photo.ts';
import { getUserStorage } from '#lib/storage/provider.ts';
import type { BuildVM } from './build-view-model.svelte';

/** What this needs of the view-model around it, picked off the class so the two cannot drift apart. */
export type PortraitPickHost = Pick<BuildVM, 'draft' | 'edit'>;

export class PortraitPick {
	constructor(private host: () => PortraitPickHost) {}

	/** A portrait the player picked but has not saved: downscaled bytes with nowhere to land yet,
	 *  because a character has no folder until it is created. Cleared once written. */
	pickedPhoto = $state<PickedPhoto | null>(null);

	/** What the sheet's portrait shows: the unsaved pick if there is one, else the file an EDITED
	 *  character already has. A new build has neither until it is saved. */
	portraitSource = $derived.by<PortraitSource | null>(() => {
		if (this.pickedPhoto) return { kind: 'picked', photo: this.pickedPhoto };
		const { draft, edit } = this.host();
		return edit && draft.photo ? { kind: 'stored', id: edit.id, name: draft.photo } : null;
	});

	/** Take the file the picker handed over: downscale it now (a phone photo is megabytes, and the
	 *  sheet shows a thumbnail), then hold the bytes until the character has somewhere to keep them.
	 *  Returns false when the file is not an image this webview can decode — the caller says so. */
	setPhoto = async (file: Blob): Promise<boolean> => {
		try {
			this.pickedPhoto = await downscalePhoto(file);
			return true;
		} catch {
			return false;
		}
	};

	/** The way out of having a portrait. The file (if any) goes at the next save, so removing one and
	 *  then abandoning the edit leaves the saved character untouched. */
	clearPhoto = () => {
		this.pickedPhoto = null;
		this.host().draft.photo = null;
	};

	/** Write a picked portrait beside the character being saved, and put its NAME in the save. The
	 *  portrait it replaces, or a cleared one, goes only once that save has landed
	 *  (`dropUnnamedPhotos`): until then it is the file the character on disk still names. */
	async persistPhoto(character: Character): Promise<void> {
		if (!this.pickedPhoto) return;
		const name = await writeCharacterPhoto(getUserStorage(), character.id, this.pickedPhoto);
		character.build.photo = name;
		this.host().draft.photo = name;
		this.pickedPhoto = null;
	}

	/** The folder never keeps a portrait nothing references. */
	dropUnnamedPhotos = (character: Character): Promise<void> =>
		removeCharacterPhotos(getUserStorage(), character.id, character.build.photo ?? null);
}
