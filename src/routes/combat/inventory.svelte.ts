/*
 * The inventory subsystem of the Combat view-model: what the character is carrying mid-session, and
 * the four things play does to it — equip, attune, change how many, use one up. Split out of
 * CombatVM the way the resource tracker and the turn economy are; CombatVM composes it as
 * `combat.inventory`, passing getters for the reactive character / graph / sheet.
 *
 * The list semantics live in `#lib/character/inventory.ts` (shared with the builder), and what each
 * press DOES is a pure action in `#lib/play/inventory.ts`. What is here is the reactive projection the
 * panel renders, and firing a shot — which stack it spends, asked when there are several.
 */
import { translator } from '#lib/i18n/index.ts';
import { contentLabel, damageWords } from '#lib/content/entry-list.ts';
import {
	ATTUNEMENT_CAP,
	attunedCount,
	isConsumable,
	isEquippable,
	needsAttunement,
	type InventoryEntry,
} from '#lib/character/inventory.ts';
import {
	attune,
	changeQuantity,
	disownItem,
	dropItem,
	ownItem,
	ownItemInstance,
	reorderInventory,
	setCoin,
	setItemAnswers,
	toggleEquip,
	useItem,
} from '#lib/play/inventory.ts';
import type { PlayContext, PlayNotice, PlayOutcome } from '#lib/play/outcome.ts';
import { COINS, costSaid, purseWeightLb, type Purse } from '#lib/rules/currency.ts';
import { say } from '#lib/util/say.ts';
import { resolveItem, type ResolvedItem } from '#lib/content/resolved-item.ts';
import {
	instanceQuestions,
	type InstanceAnswers,
	type InstanceQuestions,
	type InstanceScope,
} from '#lib/content/item-instance.ts';
import { carriedName } from '#lib/combat/carried-name.ts';
import { type ContentGraph } from '#lib/content/loader.ts';
import { app } from '#lib/stores/app.svelte.ts';
import { isRowActive } from '#lib/content/sources.svelte.ts';
import { tagInt, ITEM_TAG } from '#lib/content/item-tags.ts';
import { ammunitionStacks, firedAmmunition } from '#lib/character/ammunition.ts';
import type { Character } from '#lib/character/schema.ts';
import { RECHARGE_CONSUMABLE } from '#lib/rules/recharge.ts';
import { resourceLeft } from '#lib/play/resources.ts';
import type { CharacterSheet, ResourceOption } from '#lib/character/derive.ts';
import type { MenuKind } from '#lib/combat/helpers.ts';

/** The anchored menu a shot asks "which stack" through. */
export interface InventoryMenus {
	/** Under the trigger that asked, or centred when nothing on screen did (`null`). */
	open(kind: MenuKind, e: Event | null): void;
	close(): void;
}

/** One carried thing, as the panel reads it. Everything the row needs, resolved once. */
export interface InventoryRow {
	entry: InventoryEntry;
	name: string;
	item: ResolvedItem | undefined;
	/** Pounds for ONE of it — the row shows the stack's weight, the sum uses qty. */
	weightLb: number;
	/** The one-line "what is this" the row prints under the name: category, damage, AC. */
	meta: string;
	stat: string;
	value: string;
	equippable: boolean;
	consumable: boolean;
	attunable: boolean;
	/** What the player can do with THIS entry (ITEM-ACTS): its item's options, paid with the entry
	 *  itself or with this copy's own pool. */
	acts: ResourceOption[];
	/** What the row can be asked — which item a template is, which +N, which kind — empty for a row
	 *  that asks nothing. It stays offered after an answer: which one you found is yours to correct,
	 *  and the row's own name is where the question is asked again. */
	questions: InstanceQuestions;
	/** A question it asks is still open: a row carried from before the question was asked at Add. */
	unanswered: boolean;
}

export const INVENTORY_GROUP = {
	equipped: 'equipped',
	consumables: 'consumables',
	arms: 'arms',
	gear: 'gear',
} as const;
type InventoryGroup = (typeof INVENTORY_GROUP)[keyof typeof INVENTORY_GROUP];

export function inventoryGroupOf(
	row: Pick<InventoryRow, 'entry' | 'consumable' | 'equippable'>,
): InventoryGroup {
	if (row.entry.equipped || row.entry.attuned) return INVENTORY_GROUP.equipped;
	if (row.consumable) return INVENTORY_GROUP.consumables;
	return row.equippable ? INVENTORY_GROUP.arms : INVENTORY_GROUP.gear;
}

/** What the inventory needs from the sheet around it. */
export interface InventoryHost {
	character: Character | null;
	graph: ContentGraph | null;
	sheet: CharacterSheet | null;
	/** Carry out a play-state action on the open character; false when it was refused. */
	act(action: (character: Character, ctx: PlayContext) => PlayOutcome): boolean;
	/** Tell the player something about their character, and keep it in the log. */
	notify(notice: PlayNotice): void;
}

export class InventoryTracker {
	constructor(
		private host: () => InventoryHost,
		private menus: InventoryMenus,
	) {}
	private getCharacter = () => this.host().character;
	private getGraph = () => this.host().graph;
	private getSheet = () => this.host().sheet;
	private act: InventoryHost['act'] = (action) => this.host().act(action);

	private resolve = (ref: string, base?: string, choice?: string): ResolvedItem | undefined => {
		const graph = this.getGraph();
		if (!graph) return undefined;
		const row = graph.get(ref);
		return row?.type === 'item' ? resolveItem(graph, row, base, choice) : undefined;
	};

	private get list(): InventoryEntry[] {
		return this.getCharacter()?.build.inventory ?? [];
	}

	rows = $derived.by<InventoryRow[]>(() => {
		const c = this.getCharacter();
		if (!c) return [];
		const scope = this.instanceScope;
		const sheet = this.getSheet();
		const actsOf = (iid: string): ResourceOption[] =>
			(sheet?.resourceOptions ?? []).filter(
				(option) =>
					option.stack === iid ||
					sheet?.resources.find((pool) => pool.id === option.resourceId)?.origin === iid,
			);
		// a pool that never comes back, spent to its end, leaves the item spent: derived, never stored,
		// so taking the last spend back takes the mark with it
		const usedUp = (iid: string): boolean =>
			!!sheet?.resources.some(
				(pool) =>
					pool.origin === iid &&
					pool.recharge.trigger === RECHARGE_CONSUMABLE &&
					resourceLeft(c, sheet, pool.id) <= 0,
			);
		return c.build.inventory.map((entry) => {
			// resolved TWICE only for a template that has a base: once as the row itself is (is there a
			// question to ask?) and once as the player answered it (what does the sheet show?)
			const bare = this.resolve(entry.item);
			const item =
				entry.base || entry.choice ? this.resolve(entry.item, entry.base, entry.choice) : bare;
			const ac = item ? tagInt(item.tags, ITEM_TAG.ac) : null;
			const damage = damageWords(item?.damage, translator());
			const questions =
				scope && bare ? instanceQuestions(scope, bare.row) : { bases: [], rungs: [], choices: [] };
			const value = say(costSaid(item?.cost), translator());
			return {
				entry,
				name: this.rowName(entry, item, usedUp(entry.iid)),
				item,
				weightLb: item?.weightLb ?? 0,
				value,
				stat: ac === null ? damage : `${translator()('combat.narrow.ac')} ${ac}`,
				meta: [
					contentLabel('itemCategory', item?.row.data.category, translator()),
					damage,
					ac === null ? '' : `${translator()('combat.narrow.ac')} ${ac}`,
					// what it is worth, for the half of the game that is spending and selling. Magic items
					// carry no price in either SRD, so the cell is simply absent for them rather than zero.
					value,
				]
					.filter(Boolean)
					.join(' · '),
				equippable: isEquippable(item),
				consumable: isConsumable(item),
				acts: actsOf(entry.iid),
				attunable: needsAttunement(item),
				questions,
				unanswered:
					(questions.bases.length > 0 && !entry.base) ||
					(questions.rungs.length > 0 && entry.bonus === undefined) ||
					(questions.choices.length > 0 && !entry.choice),
			};
		});
	});

	/** A row's name, marked "(used)" while the pool that made it what it is lies spent. */
	private rowName(entry: InventoryEntry, item: ResolvedItem | undefined, spent: boolean): string {
		const name = this.nameOf(entry, item);
		return spent ? translator()('combat.inventory.usedUp', { values: { name } }) : name;
	}

	/** What a carried row is called (`carriedName`) — and the ref itself as the last resort, because
	 *  a row whose item left the graph must still be visible and removable, never a blank line. */
	private nameOf(entry: InventoryEntry, item: ResolvedItem | undefined): string {
		const graph = this.getGraph();
		if (!item || !graph) return entry.item;
		return carriedName({ graph, locale: app.activeLocale }, item.row, entry, translator());
	}

	/** The purse, and the coins the sheet shows of it. Hiding electrum is a view choice, so a hidden
	 *  coin keeps whatever is in it — and keeps weighing, if this character weighs coins at all. */
	get purse(): Purse {
		return this.getCharacter()?.play.currency ?? {};
	}
	shownCoins = $derived.by(() => {
		const hidden = new Set(this.getCharacter()?.ui.coinsHidden ?? []);
		return COINS.filter((coin) => !hidden.has(coin.id));
	});
	isCoinShown = (id: string): boolean => !(this.getCharacter()?.ui.coinsHidden ?? []).includes(id);
	/** Show/hide one denomination for this character. */
	toggleCoin = (id: string) => {
		const c = this.getCharacter();
		if (!c) return;
		const hidden = c.ui.coinsHidden;
		c.ui.coinsHidden = hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id];
	};
	setCoin = (coin: string, count: number) => this.act((c) => setCoin(c, { coin, count }));
	coinOf = (id: string): number => this.purse[id] ?? 0;

	/** Whether this character's load counts their money (`ui.coinWeight`, off by default). */
	get weighsCoins(): boolean {
		return this.getCharacter()?.ui.coinWeight ?? false;
	}
	toggleCoinWeight = () => {
		const c = this.getCharacter();
		if (c) c.ui.coinWeight = !c.ui.coinWeight;
	};
	/** What the purse adds to the load — zero unless this character weighs coins. */
	coinsLb = $derived(this.weighsCoins ? purseWeightLb(this.purse) : 0);

	/** The derive weighs the load, since the speed reads it too. */
	carriedLb = $derived.by(() => this.getSheet()?.carriedLb ?? 0);
	capacityLb = $derived.by(() => this.getSheet()?.carryingCapacity.value ?? 0);
	/** 0…1 for the load meter; 0 when nothing has told us a capacity yet. */
	load = $derived(this.capacityLb > 0 ? Math.min(1, this.carriedLb / this.capacityLb) : 0);
	overCapacity = $derived(this.capacityLb > 0 && this.carriedLb > this.capacityLb);

	attuned = $derived.by(() => attunedCount(this.list));
	attunementFull = $derived(this.attuned >= ATTUNEMENT_CAP);

	/** The shield this character carries, if any. The Combat toolbar's Shield toggle is this row's
	 *  equip button under another name: a shield in HAND is what the AC counts (`deriveAc`), so there
	 *  is one fact here and not a play flag beside it that could disagree. */
	shield = $derived(this.rows.find((r) => r.item?.row.data.category === 'shield'));

	equip = (row: string) => this.act((c, ctx) => toggleEquip(c, { row }, ctx));

	/** Attune / un-attune. Un-attuning is always allowed; a fourth item is blocked in Strict and
	 *  allowed with a note in Free (`#lib/play/inventory` ▸ `attune`). */
	attune = (row: string) => this.act((c, ctx) => attune(c, { row }, ctx));

	bump = (row: string, by: number) => this.act((c, ctx) => changeQuantity(c, { row, by }, ctx));

	/** Reorder what the character carries. The inventory ARRAY is the order — nothing new is stored,
	 *  and a reorder persists the way every other inventory edit does. */
	reorder = (rows: string[]) => this.act((c, ctx) => reorderInventory(c, { rows }, ctx));

	/** The same reorder by keyboard — one step up or down, for the people a drag excludes. */
	move = (row: string, by: -1 | 1) => {
		const order = this.list.map((entry) => entry.iid);
		const at = order.indexOf(row);
		const to = at + by;
		if (at < 0 || to < 0 || to >= order.length) return;
		const swapped = order[to];
		if (swapped === undefined) return;
		order[to] = row;
		order[at] = swapped;
		this.reorder(order);
	};

	/** Own one more of something, and put one back. Both are BUILD writes made from play: the builder
	 *  still decides what a character owns, and this is the same act reached from where you notice it
	 *  — a looted item mid-session. Quantity beyond the first is `bump`'s job. */
	add = (item: string) => this.act((c, ctx) => ownItem(c, { item }, ctx));
	/** Stop carrying an item altogether — what the picker's second press on a taken row means. */
	putBack = (item: string) => this.act((c, ctx) => disownItem(c, { item }, ctx));
	remove = (row: string) => this.act((c, ctx) => dropItem(c, { row }, ctx));

	/** Where an instance's questions are asked from: this character's edition and language, and the
	 *  sources they enabled. Null before a character and a graph exist. */
	get instanceScope(): InstanceScope | null {
		const graph = this.getGraph();
		const c = this.getCharacter();
		return graph && c
			? { graph, system: c.system, locale: app.activeLocale, isActive: isRowActive }
			: null;
	}

	/** Carry one particular instance, its questions answered as it is added. */
	addInstance = (item: string, answers: InstanceAnswers) =>
		this.act((c, ctx) => ownItemInstance(c, { item, answers }, ctx));

	/** Answer again which one a carried row is — the item a template is, the +N, the kind. */
	reanswer = (row: string, answers: InstanceAnswers) =>
		this.act((c, ctx) => setItemAnswers(c, { row, answers }, ctx));

	/** FINESSE-ABILITY: which ability a finesse weapon is swung with, the fifth play-time verb on
	 *  something carried. Keyed by the weapon KIND, so a +1 Rapier and a plain one answer together —
	 *  they are one weapon as far as the choice goes. RAW offers this every swing; storing it per kind
	 *  is the tracker remembering what you keep saying, not deciding for you. */
	setFinesseAbility = (kindId: string, ability: 'str' | 'dex') => {
		const build = this.getCharacter()?.build;
		if (build) build.finesseAbility[kindId] = ability;
	};

	/** Spend one — or `count`, never more than the stack holds. */
	use = (row: string, count = 1) => this.act((c, ctx) => useItem(c, { row, count }, ctx));
	/** Whether a shot spends what it fires (`ui.trackAmmunition`, off by default). */
	get tracksAmmunition(): boolean {
		return this.getCharacter()?.ui.trackAmmunition ?? false;
	}
	toggleAmmunitionTracking = () => {
		const c = this.getCharacter();
		if (c) c.ui.trackAmmunition = !c.ui.trackAmmunition;
	};

	/** The carried stacks the weapon behind an attack can fire, or undefined when it fires none. */
	ammunitionFor = (weaponId: string): InventoryRow[] | undefined => {
		const weapon = this.rows.find((r) => r.item?.row.id === weaponId)?.item;
		const fired = weapon ? firedAmmunition(weapon.tags) : undefined;
		if (!fired) return undefined;
		const carried = this.rows.flatMap((r) =>
			r.item
				? [{ row: r, category: String(r.item.row.data.category ?? ''), tags: r.item.tags }]
				: [],
		);
		return ammunitionStacks(fired, carried).map((s) => s.row);
	};

	/** A shot waiting on "which stack": the shot itself, and how many it fires. */
	shotPending = $state<{ stacks: InventoryRow[]; fire: () => boolean; shots: number } | null>(null);

	/**
	 * Fire, and spend what was fired — only once the shot actually happened, so an attack the turn
	 * could not pay for costs no arrow. With tracking off, or a weapon that fires nothing, this is just
	 * the shot. One stack is the one; several ask first; none says so and fires anyway — the tracker
	 * keeps the count, it does not take the bow out of the player's hands.
	 *
	 * `shots` is how many one press fires — an action that makes several attacks is one press. `e` is
	 * the trigger the "which stack" menu hangs under, or null when no control on screen fired it.
	 */
	shoot = (weaponId: string, e: Event | null, fire: () => boolean, shots = 1) => {
		const stacks = this.tracksAmmunition ? this.ammunitionFor(weaponId) : undefined;
		if (!stacks) {
			fire();
			return;
		}
		if (stacks.length > 1) {
			this.shotPending = { stacks, fire, shots };
			this.menus.open('ammo', e);
			return;
		}
		const only = stacks[0];
		if (!fire()) return;
		if (only) this.use(only.entry.iid, shots);
		else this.host().notify({ text: { key: 'combat.notice.noAmmunition' } });
	};

	/** Finish the waiting shot from the stack the player picked. */
	shootFrom = (row: string) => {
		const pending = this.shotPending;
		if (!pending) return;
		this.shotPending = null;
		this.menus.close();
		if (pending.fire()) this.use(row, pending.shots);
	};
}
