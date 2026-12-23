/*
 * What content a draft names: the refs held per type, and swapping them for their counterparts.
 */
import type { ContentType } from '#lib/content/schemas.ts';
import type { DraftState } from './draft';

/** RV3: the refs the draft currently holds for a content type. A picker keeps these even when their
 *  source is disabled, so a selection made BEFORE turning a source off never vanishes from its own
 *  picker (and stays re-pickable) — mirroring how the spellbook keeps the character's own spells
 *  regardless of the source filter. Refs are stored as `effectiveId` (the picker option values). */
export function selectedRefs(draft: DraftState, type: ContentType): Set<string> {
	return new Set((refsHeld(draft)[type] ?? []).filter((x): x is string => !!x));
}

/** Every ref the draft holds, by the type it was picked from. ONE table: a newly picked field is
 *  added here and both readers — the per-type picker filter and the edition switch — see it. */
function refsHeld(draft: DraftState): Partial<Record<ContentType, (string | null)[]>> {
	return {
		species: [draft.speciesId],
		species_option: [draft.speciesOptionId],
		background: [draft.backgroundId],
		class: draft.classes.map((c) => c.classId),
		subclass: draft.classes.map((c) => c.subclassId),
		feat: Object.values(draft.slotFeats),
		language: [...draft.selectedLanguages, ...draft.droppedLanguages],
		item: draft.inventory.map((i) => i.item),
		spell: draft.selectedSpells,
	};
}

/** Every ref the draft holds, rewritten through `to` — the same fields as `refsHeld`, which the
 *  test over both holds to. A pick the edition switch carries is the same pick under a new ref. */
export function remapRefs(draft: DraftState, to: (type: ContentType, ref: string) => string): void {
	const one = (type: ContentType, ref: string | null) => (ref ? to(type, ref) : ref);
	draft.speciesId = one('species', draft.speciesId);
	draft.speciesOptionId = one('species_option', draft.speciesOptionId);
	draft.backgroundId = one('background', draft.backgroundId);
	for (const row of draft.classes) {
		row.classId = one('class', row.classId);
		row.subclassId = one('subclass', row.subclassId);
	}
	draft.classToolPicks = Object.fromEntries(
		Object.entries(draft.classToolPicks).map(([ref, tools]) => [to('class', ref), tools]),
	);
	for (const [key, ref] of Object.entries(draft.slotFeats)) draft.slotFeats[key] = to('feat', ref);
	draft.selectedLanguages = draft.selectedLanguages.map((r) => to('language', r));
	draft.droppedLanguages = draft.droppedLanguages.map((r) => to('language', r));
	draft.inventory = draft.inventory.map((i) => ({ ...i, item: to('item', i.item) }));
	draft.selectedSpells = draft.selectedSpells.map((r) => to('spell', r));
	draft.spellbook = Object.fromEntries(
		Object.entries(draft.spellbook).map(([spell, entry]) => [
			to('spell', spell),
			{
				...entry,
				caster: to(entry.caster.startsWith('subclass:') ? 'subclass' : 'class', entry.caster),
			},
		]),
	);
}

/** Flat, for anything that has to look at the whole set of picks rather than one type of them. */
export function allSelectedRefs(draft: DraftState): { type: ContentType; ref: string }[] {
	return Object.entries(refsHeld(draft)).flatMap(([type, refs]) =>
		refs.flatMap((ref) => (ref ? [{ type: type as ContentType, ref }] : [])),
	);
}
