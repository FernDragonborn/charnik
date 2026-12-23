/*
 * The casting tables as content states them: slots per level for a kind, and the cantrips, prepared
 * spells and book spells a class has at a level.
 */
import type { ContentGraph } from '../content/loader';
import type { SlotTable } from '../rules/spellcasting';

const num = (v: unknown): number | undefined => (v === '' || v == null ? undefined : Number(v));

/** The nine spell-slot columns, as literal keys so `spell_slots` rows are read type-safely (a
 *  `slot_${number}` template would be too wide for `keyof SpellSlots`). */
const SLOT_COLUMNS = [
	'slot_1',
	'slot_2',
	'slot_3',
	'slot_4',
	'slot_5',
	'slot_6',
	'slot_7',
	'slot_8',
	'slot_9',
] as const;

/** Build a slot table (charLevel → counts) for a `kind`, scoped to the character's edition. */
export function slotTable(graph: ContentGraph, kind: string, systems: string[]): SlotTable {
	const m = new Map<number, number[]>();
	for (const r of graph.list('spell_slots')) {
		if (r.data.kind !== kind) continue;
		if (!r.systems.some((s) => systems.includes(s))) continue;
		m.set(
			r.data.level,
			SLOT_COLUMNS.map((col) => r.data[col] || 0),
		);
	}
	return m;
}

/** Cantrips-known + prepared/known-set size for a class at a level (from class_casting). */
export function castingCounts(
	graph: ContentGraph,
	classId: string,
	level: number,
	systems: string[],
): { cantrips: number | undefined; prepared: number | undefined; book: number | undefined } {
	// FILL-DOWN (E5): a class_casting table may be sparse (rows only where counts change). Use the
	// highest defined level ≤ the target — a gap means "unchanged since the last row", NOT zero.
	let best: {
		level: number;
		cantrips: number | undefined;
		prepared: number | undefined;
		book: number | undefined;
	} | null = null;
	for (const r of graph.list('class_casting')) {
		if (r.data.class_id !== classId) continue;
		if (!r.systems.some((s) => systems.includes(s))) continue;
		const rowLevel = r.data.level;
		if (rowLevel > level || (best && rowLevel <= best.level)) continue;
		best = {
			level: rowLevel,
			cantrips: num(r.data.cantrips_known),
			prepared: num(r.data.prepared_known),
			book: num(r.data.spellbook_known),
		};
	}
	return best
		? { cantrips: best.cantrips, prepared: best.prepared, book: best.book }
		: { cantrips: undefined, prepared: undefined, book: undefined };
}
