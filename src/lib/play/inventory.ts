/*
 * What play does to what a character carries, as actions: equip, attune, change how many, use one
 * up, answer what a row asks (which weapon it is, which +N, which damage type), and the purse.
 *
 * The inventory is BUILD data — the builder decides what a character owns — and these are the same
 * acts reached from where you notice them. They are actions like any other because what is equipped
 * and attuned moves the sheet: an item's `hp_max` leaving has to pull hit points down wherever the
 * item was taken off. The list semantics are `#lib/character/inventory.ts`, shared with the builder.
 */
import { isStrictIn } from '#lib/character/rule-enforcement.ts';
import { storedCount } from './stored-count';
import {
	ATTUNEMENT_CAP,
	addItem,
	addItemInstance,
	answerItem,
	attunedCount,
	bumpQty,
	removeItem,
	removeItemsOf,
	toggleAttuned,
	toggleEquipped,
	wornSlotIn,
	useOne,
	type InventoryEntry,
} from '#lib/character/inventory.ts';
import type { Character } from '#lib/character/schema.ts';
import type { InstanceAnswers } from '#lib/content/item-instance.ts';
import { quietly, type PlayContext, type PlayOutcome } from './outcome';
import { settled } from './settle';

const withInventory = (character: Character, inventory: InventoryEntry[]): Character => ({
	...character,
	build: { ...character.build, inventory },
});

/** An action that is one change to the list. */
const listAction =
	<Intent>(change: (list: readonly InventoryEntry[], intent: Intent) => InventoryEntry[]) =>
	(character: Character, intent: Intent, ctx: PlayContext): PlayOutcome =>
		settled(quietly(withInventory(character, change(character.build.inventory, intent))), ctx);

/** Put on or take off — a shield in hand is what the Armor Class counts, and one is all it counts. */
export const toggleEquip = (
	character: Character,
	{ row }: { row: string },
	ctx: PlayContext,
): PlayOutcome =>
	settled(
		quietly(
			withInventory(
				character,
				toggleEquipped(character.build.inventory, row, wornSlotIn(ctx.graph)),
			),
		),
		ctx,
	);

/** Start carrying an item, and stop carrying it altogether — the two a picker asks for, which
 *  speak of the ITEM. `dropItem` is one row leaving. */
export const ownItem = listAction<{ item: string }>((list, { item }) => addItem(list, item));
/** Start carrying one particular instance — see `addItemInstance`. */
export const ownItemInstance = listAction<{ item: string; answers: InstanceAnswers }>(
	(list, { item, answers }) => addItemInstance(list, item, answers),
);
export const disownItem = listAction<{ item: string }>((list, { item }) =>
	removeItemsOf(list, item),
);
/** One row leaves — said, so its line in the log carries what Undo puts back with its quantity,
 *  attunement and answers. */
export function dropItem(
	character: Character,
	{ row }: { row: string },
	ctx: PlayContext,
): PlayOutcome {
	const entry = character.build.inventory.find((carried) => carried.iid === row);
	if (!entry) return { ...quietly(character), refused: true };
	const dropped = settled(
		quietly(withInventory(character, removeItem(character.build.inventory, row))),
		ctx,
	);
	return {
		...dropped,
		undoable: true,
		notices: [
			{ text: { key: 'combat.notice.itemDropped' }, rows: { item: entry.item } },
			...dropped.notices,
		],
	};
}

/** One row becomes another item — a staff gone to a plain quarterstaff at its last charge. It keeps
 *  its place, quantity and wear; the answers it was given were about what it was, and go. */
export function replaceItem(
	character: Character,
	{ row, item }: { row: string; item: string },
	ctx: PlayContext,
): PlayOutcome {
	const entry = character.build.inventory.find((carried) => carried.iid === row);
	if (!entry || !ctx.graph.get(item)) return { ...quietly(character), refused: true };
	const inventory = character.build.inventory.map((carried) => {
		if (carried.iid !== row) return carried;
		const { base: _base, bonus: _bonus, choice: _choice, ...kept } = carried;
		return { ...kept, item };
	});
	const replaced = settled(quietly(withInventory(character, inventory)), ctx);
	return {
		...replaced,
		undoable: true,
		notices: [
			{ text: { key: 'combat.notice.itemBecame' }, rows: { item: entry.item, into: item } },
			...replaced.notices,
		],
	};
}

/** Change how many of a stack are carried. */
export const changeQuantity = listAction<{ row: string; by: number }>((list, { row, by }) =>
	bumpQty(list, row, by),
);

/**
 * Reorder what is carried. The inventory ARRAY is the order. Rows the caller does not name keep
 * their places at the end rather than being dropped: a list rebuilt from a drag is the view's idea
 * of the list, and the character's is the one that counts.
 */
export const reorderInventory = listAction<{ rows: readonly string[] }>((list, { rows }) => {
	const byRow = new Map(list.map((entry) => [entry.iid, entry]));
	const moved = rows.flatMap((iid) => byRow.get(iid) ?? []);
	return [...moved, ...list.filter((entry) => !rows.includes(entry.iid))];
});

/** Which one a carried row is, answered again (`answerItem`). */
export const setItemAnswers = listAction<{ row: string; answers: InstanceAnswers }>(
	(list, { row, answers }) => answerItem(list, row, answers),
);

/**
 * Attune, or stop. Stopping is always allowed. Attuning past the cap is REFUSED in Strict and
 * allowed with a note in Free — the same split the builder's caps use: the mode the character was
 * built in decides whether a cap is a wall or a note.
 */
export function attune(
	character: Character,
	{ row }: { row: string },
	ctx: PlayContext,
): PlayOutcome {
	const list = character.build.inventory;
	const entry = list.find((carried) => carried.iid === row);
	if (!entry) return quietly(character);
	const over = !entry.attuned && attunedCount(list) >= ATTUNEMENT_CAP;
	if (over && isStrictIn(character.ui, 'equipment'))
		return {
			...quietly(character),
			refused: true,
			notices: [
				{
					text: { key: 'combat.notice.attunementFull', values: { cap: ATTUNEMENT_CAP } },
					description: { key: 'combat.notice.attunementFullBody' },
				},
			],
		};
	return settled(
		{
			...quietly(withInventory(character, toggleAttuned(list, row))),
			notices: over
				? [
						{
							text: { key: 'combat.notice.overAttunement', values: { cap: ATTUNEMENT_CAP } },
							description: { key: 'combat.notice.overAttunementBody' },
						},
					]
				: [],
		},
		ctx,
	);
}

/** The play strip and the log use the same item-use wording. */
export const USED_ITEM_NOTICE = 'combat.notice.usedItem';

/** Spend one of a stack — or `count`, never more than it holds. The last one leaves the list, so a
 *  used-up stack does not linger as a zero row. */
export function useItem(
	character: Character,
	{ row, count = 1 }: { row: string; count?: number },
	ctx: PlayContext,
): PlayOutcome {
	const entry = character.build.inventory.find((carried) => carried.iid === row);
	if (!entry) return quietly(character);
	const spent = Math.min(count, entry.qty);
	let list: InventoryEntry[] = [...character.build.inventory];
	for (let i = 0; i < spent; i++) list = useOne(list, row);
	return settled(
		{
			...quietly(withInventory(character, list)),
			notices: [
				{
					text: { key: USED_ITEM_NOTICE },
					description: { key: 'combat.notice.itemsLeft', values: { count: entry.qty - spent } },
					rows: { name: entry.item },
				},
			],
		},
		ctx,
	);
}

/** How many of one coin the purse holds. */
export function setCoin(
	character: Character,
	{ coin, count }: { coin: string; count: number },
): PlayOutcome {
	const currency = { ...character.play.currency, [coin]: storedCount(Math.floor(count)) };
	return quietly({ ...character, play: { ...character.play, currency } });
}
