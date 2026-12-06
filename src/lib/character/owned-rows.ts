import type { Character } from './schema';
import type { ContentGraph } from '../content/loader';
import { characterFeatures } from './features';

/** Every content row the character HAS — its spells, its items, its features — each once, in that
 *  order: what the character search (`Ctrl+Shift+K`) looks through. */
export function ownedRowRefs(character: Character, graph: ContentGraph): string[] {
	const refs = [
		...character.build.spells.map((known) => known.spell),
		...character.build.inventory.map((entry) => entry.item),
		...characterFeatures(character, graph).map((feature) => feature.row.effectiveId),
	];
	return [...new Set(refs)];
}
