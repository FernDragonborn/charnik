/*
 * What a resource pool is CALLED, looked up from its `resource` content row by the id
 * `grant_resource:<id>:…` names it with. Why the name is content and not made from the id is said
 * at that schema (`content/schemas.ts`). A pool with no row falls back to `titleCase(id)`.
 */
import type { ContentGraph, LoadedRow } from '../content/loader';
import { rowName } from '../content/loader';
import type { ResourceDef } from '../effects/facts';
import type { System } from '../rules/pipeline';

/** Pool id → its authored name, for the active edition + enabled sources. Ids with no row are
 *  absent, which is what leaves the engine's fallback in charge. */
export function resourceNames(
	graph: ContentGraph,
	system: System,
	isActive: (row: LoadedRow) => boolean,
): Map<string, string> {
	const out = new Map<string, string>();
	for (const row of graph.list('resource', { system })) {
		if (!isActive(row) || out.has(row.id)) continue; // first active row wins, like every other scan
		out.set(row.id, rowName(row));
	}
	return out;
}

/** The pools, each carrying the name content gives it (or the one the engine derived, unchanged). */
export const namedResources = (defs: ResourceDef[], names: Map<string, string>): ResourceDef[] =>
	defs.map((d) => {
		const name = names.get(d.pool ?? d.id);
		return name === undefined ? d : { ...d, name };
	});

/** Each pool by the id the content names it, to the keys it is stored under: one per carried copy
 *  of an item, the id itself for any other. */
export function poolKeysOf(defs: readonly ResourceDef[]): Map<string, string[]> {
	const keys = new Map<string, string[]>();
	for (const def of defs) {
		const authored = def.pool ?? def.id;
		keys.set(authored, [...(keys.get(authored) ?? []), def.id]);
	}
	return keys;
}
