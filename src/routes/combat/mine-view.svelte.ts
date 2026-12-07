/*
 * Mine for the Combat view-model (`#lib/combat/mine.ts` holds the rules): what this screen has
 * pinned, in the order Mine shows it, and the one way to pin or unpin from any row. Composed by
 * CombatVM as `combat.mine`, reading the character through a getter as FeatureView does.
 */
import type { Character } from '#lib/character/schema.ts';
import { arrangementOf, editableArrangementOf } from '#lib/character/arrangement.ts';
import {
	MINE_ORDER,
	MINE_ROW_ORDER,
	MINE_STARTER,
	mineEntries,
	mineKey,
	mineOrderOf,
	mineRuns,
	mineStarterOf,
	pinAll,
	togglePinned,
	type MineEntry,
	type MineKind,
	type MineOrder,
} from '#lib/combat/mine.ts';
import { playLayout } from './play-layout.svelte.ts';

export class MineView {
	constructor(private getCharacter: () => Character | null) {}

	private get ui(): Character['ui'] | undefined {
		return this.getCharacter()?.ui;
	}

	order = $derived<MineOrder>(mineOrderOf(this.ui?.mineOrder ?? MINE_ORDER.kind));
	entries = $derived<MineEntry[]>(
		this.ui ? mineEntries(arrangementOf(this.ui, playLayout.screen), this.order) : [],
	);
	runs = $derived(mineRuns(this.entries));
	private keys = $derived(new Set(this.entries.map(mineKey)));

	isPinned = (kind: MineKind, id: string): boolean => this.keys.has(mineKey({ kind, id }));

	togglePin = (kind: MineKind, id: string): void => {
		const ui = this.ui;
		if (ui) togglePinned(editableArrangementOf(ui, playLayout.screen), { kind, id });
	};

	/** The row menu's pin, for any row of a kind. */
	pinFor = (kind: MineKind, id: string) => ({
		on: this.isPinned(kind, id),
		toggle: () => this.togglePin(kind, id),
	});

	/** Mine is empty and has not had its starter set taken or declined. */
	offersStarter = $derived(
		this.entries.length === 0 && mineStarterOf(this.ui?.mineStarter ?? '') === MINE_STARTER.offer,
	);

	/** Pin the starter set on every screen, since the offer is the character's and is made once. */
	takeStarter = (entries: readonly MineEntry[]): void => {
		const ui = this.ui;
		if (!ui) return;
		pinAll(ui, entries);
		if (ui.phoneArrangement) pinAll(ui.phoneArrangement, entries);
		ui.mineStarter = MINE_STARTER.settled;
	};

	declineStarter = (): void => {
		const ui = this.ui;
		if (ui) ui.mineStarter = MINE_STARTER.settled;
	};

	setOrder = (order: MineOrder): void => {
		const ui = this.ui;
		if (ui) ui.mineOrder = order;
	};

	/** The player's order across kinds, from a drag or a step of a key. */
	setRowOrder = (keys: string[]): void => {
		const ui = this.ui;
		if (ui) editableArrangementOf(ui, playLayout.screen).rowOrder[MINE_ROW_ORDER] = keys;
	};
}
