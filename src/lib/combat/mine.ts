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
import { UNARMED_STRIKE_ID, type Attack } from './attacks.ts';
import { orderRows } from './row-order.ts';
import type { SpellRow } from './spells.ts';

/** What a pinned row is, in the order Mine groups them. */
export const MINE_KIND = {
	attack: 'attack',
	spell: 'spell',
	action: 'action',
	feature: 'feature',
	resource: 'resource',
	skill: 'skill',
	check: 'check',
	save: 'save',
	item: 'item',
} as const;
export type MineKind = (typeof MINE_KIND)[keyof typeof MINE_KIND];
const KIND_ORDER: readonly MineKind[] = Object.values(MINE_KIND);

/** How Mine orders its rows. Read through `mineOrderOf`: a value this build does not know is `kind`. */
export const MINE_ORDER = { kind: 'kind', free: 'free' } as const;
export type MineOrder = (typeof MINE_ORDER)[keyof typeof MINE_ORDER];
export const mineOrderOf = (stored: string): MineOrder =>
	stored === MINE_ORDER.free ? MINE_ORDER.free : MINE_ORDER.kind;

/** Whether an empty Mine still offers its starter set: until the player takes it or declines it. Read
 *  through `mineStarterOf`: a value this build does not know is `settled`, so nothing is offered twice. */
export const MINE_STARTER = { offer: 'offer', settled: 'settled' } as const;
export type MineStarter = (typeof MINE_STARTER)[keyof typeof MINE_STARTER];
export const mineStarterOf = (stored: string): MineStarter =>
	stored === MINE_STARTER.offer ? MINE_STARTER.offer : MINE_STARTER.settled;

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

/** Pin each entry not pinned yet, in place; an entry already pinned stays where it is. */
export function pinAll(arrangement: Arrangement, entries: readonly MineEntry[]): void {
	for (const entry of entries) if (!isPinned(arrangement, entry)) togglePinned(arrangement, entry);
}

/** How much of each kind the starter set takes: a turn's worth, so the whole of it is seen at once and the
 *  player adds what is theirs. A level 1 and a level 20 character are offered the same amount. */
const STARTER_SIZE = { attack: 2, attackCantrip: 1, spell: 4, resource: 3 } as const;

type StarterSpell = Pick<
	SpellRow,
	'id' | 'ref' | 'level' | 'prepState' | 'resolution' | 'castTimeIcon'
>;
/** What a turn is spent on, first: a spell that rolls something and is cast beside the action, then one
 *  that rolls, then one that is quick. A spell that is neither is looked up when it is wanted. */
const turnWorth = (spell: StarterSpell): number =>
	(spell.resolution ? 2 : 0) + (spell.castTimeIcon ? 1 : 0);

/** The weapons in hand; bare fists only for a character who has none, or whose fists roll a die. */
const starterAttacks = (attacks: readonly StarterAttack[]): readonly StarterAttack[] => {
	const armed = attacks.filter(
		(attack) =>
			attack.id !== UNARMED_STRIKE_ID ||
			attack.damageParts.some((part) => Object.keys(part.pool).length > 0),
	);
	return armed.length ? armed : attacks;
};
type StarterAttack = Pick<Attack, 'id' | 'damageParts'>;

/** What a character's empty Mine is offered: the attacks, the prepared spells a turn is most often spent
 *  on, the highest level first, and the resources. */
export function starterEntries(rows: {
	attacks: readonly StarterAttack[];
	spells: readonly StarterSpell[];
	resourceIds: readonly string[];
}): MineEntry[] {
	// one spell can be prepared from two books, and in two groups; it is offered once
	const prepared = rows.spells.filter(
		(spell, index) =>
			spell.prepState &&
			rows.spells.findIndex((other) => other.prepState && other.id === spell.id) === index,
	);
	const cantrips = prepared.filter((r) => r.level === 0 && r.resolution);
	const levelled = prepared
		.filter((r) => r.level > 0 && turnWorth(r) > 0)
		.sort((a, b) => turnWorth(b) - turnWorth(a) || b.level - a.level);
	const spells = [
		...cantrips.slice(0, STARTER_SIZE.attackCantrip),
		...levelled.slice(0, STARTER_SIZE.spell),
	];
	return [
		...starterAttacks(rows.attacks)
			.slice(0, STARTER_SIZE.attack)
			.map(({ id }) => ({ kind: MINE_KIND.attack, id })),
		...spells.map(({ ref }) => ({ kind: MINE_KIND.spell, id: ref })),
		...rows.resourceIds
			.slice(0, STARTER_SIZE.resource)
			.map((id) => ({ kind: MINE_KIND.resource, id })),
	];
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
