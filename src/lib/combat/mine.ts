/*
 * Mine: the rows a player pinned, from every panel, on one surface (`internals/ui.md` ▸ Mine). A pin
 * is one fact — the star on a row means "in Mine", and the pinned row still stands on top of its own
 * panel — so unpinning from either place takes it out of both. A pin is a view preference: it never
 * changes what the character has.
 *
 * Spells and features keep the pin lists they already had; every other kind lives in `rowsPinned` as
 * `<kind>|<id>`. Mine is ordered by kind, or by the player across kinds (`rowOrder.mine`).
 */
import type { Arrangement } from '#lib/character/arrangement.ts';
import { orderRows } from './row-order.ts';

/** What a pinned row is, in the order Mine groups them. */
export const MINE_KIND = {
	attack: 'attack',
	spell: 'spell',
	action: 'action',
	feature: 'feature',
	resource: 'resource',
	skill: 'skill',
	item: 'item',
} as const;
export type MineKind = (typeof MINE_KIND)[keyof typeof MINE_KIND];
const KIND_ORDER: readonly MineKind[] = Object.values(MINE_KIND);

/** How Mine orders its rows. Read through `mineOrderOf`: a value this build does not know is `kind`. */
export const MINE_ORDER = { kind: 'kind', free: 'free' } as const;
export type MineOrder = (typeof MINE_ORDER)[keyof typeof MINE_ORDER];
export const mineOrderOf = (stored: string): MineOrder =>
	stored === MINE_ORDER.free ? MINE_ORDER.free : MINE_ORDER.kind;

/** The `rowOrder` key Mine's own order is kept under. */
export const MINE_ROW_ORDER = 'mine';

export interface MineEntry {
	kind: MineKind;
	id: string;
}

const SEPARATOR = '|';
export const mineKey = ({ kind, id }: MineEntry): string => `${kind}${SEPARATOR}${id}`;

function parseMineKey(key: string): MineEntry | undefined {
	const at = key.indexOf(SEPARATOR);
	const kind = KIND_ORDER.find((known) => known === key.slice(0, at));
	return at > 0 && kind ? { kind, id: key.slice(at + 1) } : undefined;
}

/** The list a kind's pins are kept in. */
function pinList(arrangement: Arrangement, kind: MineKind): string[] {
	if (kind === MINE_KIND.spell) return arrangement.spellsPinned;
	if (kind === MINE_KIND.feature) return arrangement.featuresPinned;
	return arrangement.rowsPinned;
}
const storedAs = (entry: MineEntry): string =>
	entry.kind === MINE_KIND.spell || entry.kind === MINE_KIND.feature ? entry.id : mineKey(entry);

export const isPinned = (arrangement: Arrangement, entry: MineEntry): boolean =>
	pinList(arrangement, entry.kind).includes(storedAs(entry));

/** Pin or unpin, in place on an arrangement this screen may change. */
export function togglePinned(arrangement: Arrangement, entry: MineEntry): void {
	const stored = storedAs(entry);
	const list = pinList(arrangement, entry.kind);
	const next = list.includes(stored) ? list.filter((x) => x !== stored) : [...list, stored];
	if (entry.kind === MINE_KIND.spell) arrangement.spellsPinned = next;
	else if (entry.kind === MINE_KIND.feature) arrangement.featuresPinned = next;
	else arrangement.rowsPinned = next;
}

/** Every pin, each kind in the order it was pinned. */
function pinnedEntries(arrangement: Arrangement): MineEntry[] {
	return [
		...arrangement.spellsPinned.map((id) => ({ kind: MINE_KIND.spell, id })),
		...arrangement.featuresPinned.map((id) => ({ kind: MINE_KIND.feature, id })),
		...arrangement.rowsPinned.flatMap((key) => parseMineKey(key) ?? []),
	];
}

/** Mine's rows in the order it shows them. */
export function mineEntries(arrangement: Arrangement, order: MineOrder): MineEntry[] {
	const pinned = pinnedEntries(arrangement);
	if (order === MINE_ORDER.free)
		return orderRows(pinned, mineKey, arrangement.rowOrder[MINE_ROW_ORDER]);
	return KIND_ORDER.flatMap((kind) => pinned.filter((entry) => entry.kind === kind));
}

/** Consecutive rows of one kind, each drawn by its own panel. */
export function mineRuns(entries: readonly MineEntry[]): { kind: MineKind; ids: string[] }[] {
	const runs: { kind: MineKind; ids: string[] }[] = [];
	for (const { kind, id } of entries) {
		const last = runs.at(-1);
		if (last?.kind === kind) last.ids.push(id);
		else runs.push({ kind, ids: [id] });
	}
	return runs;
}
