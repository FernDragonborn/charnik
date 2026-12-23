/*
 * Changing the edition a draft is built in: every pick becomes its counterpart in the other edition, and
 * one with no counterpart is taken off, said before the switch.
 */
import type { LoadedRow } from '#lib/content/loader.ts';
import { type ContentType } from '#lib/content/schemas.ts';
import { type SystemId } from '#lib/stores/app.svelte.ts';
import { rowName } from './rows';
import { allSelectedRefs, remapRefs } from './draft-refs';
import { switchClass } from './class-picks-cache';
import type { BuildVM } from './build-view-model.svelte';

/** What this needs of the view-model around it, picked off the class so the two cannot drift apart. */
export type EditionSwitchHost = Pick<
	BuildVM,
	'classPicks' | 'classRows' | 'draft' | 'feats' | 'graph' | 'origin'
>;

export class EditionSwitch {
	constructor(private host: () => EditionSwitchHost) {}

	/**
	 * The row a pick becomes in `system`: itself when it is there, else the row of the same type and
	 * id the other edition ships (a 5e Rogue is the 5.5e Rogue's counterpart), else
	 * nothing. A ref that resolves to nothing at all stays as it is — that pick is already broken,
	 * and switching is not what broke it.
	 */
	private counterpartIn(system: SystemId, ref: string): { row: LoadedRow | null; ref: string } {
		const row = this.host().graph?.get(ref);
		if (!row || row.systems.includes(system)) return { row: row ?? null, ref };
		const there = this.host()
			.graph?.list(row.type)
			.find((r) => r.id === row.id && r.systems.includes(system));
		return { row: there ?? null, ref: there?.effectiveId ?? ref };
	}

	/** What switching to `system` would drop: every pick with no counterpart in that edition. */
	picksLostBySwitching = (system: SystemId): { type: ContentType; ref: string; name: string }[] => {
		const graph = this.host().graph;
		if (!graph) return [];
		return allSelectedRefs(this.host().draft).flatMap(({ type, ref }) => {
			const row = graph.get(ref);
			return row && !this.counterpartIn(system, ref).row ? [{ type, ref, name: rowName(row) }] : [];
		});
	};

	/**
	 * Change the edition, taking the picks the new one has no row for with it.
	 *
	 * Leaving them in place is what made a 5e Half-Elf keep applying its +1/+1 after a flip to 5.5e:
	 * the species still RESOLVED by id, so the boost was still allocated, while the chips that let
	 * you see or clear it were gone with the edition that offered them. A pick the current edition
	 * cannot show is a pick nobody can undo.
	 */
	switchSystem = (system: SystemId) => {
		const { draft, origin, feats, classRows, classPicks } = this.host();
		const dropped = new Set(this.picksLostBySwitching(system).map((p) => p.ref));
		draft.system = system;
		remapRefs(draft, (_type, ref) => this.counterpartIn(system, ref).ref);
		if (!dropped.size) return;
		if (draft.speciesId && dropped.has(draft.speciesId)) origin.pickSpecies(null);
		if (draft.speciesOptionId && dropped.has(draft.speciesOptionId)) draft.speciesOptionId = null;
		if (draft.backgroundId && dropped.has(draft.backgroundId)) origin.pickBackground(null);
		draft.classes.forEach((row, i) => {
			if (row.subclassId && dropped.has(row.subclassId)) classRows.setSubclass(i, null);
			// through `switchClass`, so the row's slot picks and its stash are handled the one way
			if (row.classId && dropped.has(row.classId)) switchClass(draft, i, null, classPicks);
		});
		for (const [key, ref] of Object.entries(draft.slotFeats))
			if (dropped.has(ref)) feats.setSlotFeat(key, '');
		draft.selectedLanguages = draft.selectedLanguages.filter((r) => !dropped.has(r));
		draft.selectedSpells = draft.selectedSpells.filter((r) => !dropped.has(r));
		draft.inventory = draft.inventory.filter((i) => !dropped.has(i.item));
	};
}
