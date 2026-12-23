/*
 * The panel-layout subsystem of the Combat view-model: the two drag-reorderable panel columns, the
 * collapse state, and the svelte-dnd-action handlers. Split out of CombatVM so the layout concern is
 * one cohesive unit; CombatVM composes it as `combat.layout` and wires persistence via the
 * constructor callbacks — the column order round-trips onto the character's `ui.panelColumns` and
 * the collapsed ids onto `ui.panelsCollapsed`, because the arrangement is per character.
 */
import { movedOrder, orderRows, ROW_PANEL, UNNAMED_ROWS } from '#lib/combat/row-order.ts';
import type { CharacterUi } from '#lib/character/schema.ts';
import { arrangementOf, editableArrangementOf } from '#lib/character/arrangement.ts';
import { playLayout } from './play-layout.svelte.ts';
import { CHARACTER_PANEL, PANEL_RENAMED } from './character-panel';

/** Which way a keyboard move goes. Up/down reorders inside a column; left/right hands the panel to
 *  the other one — between them they reach every arrangement a drag can. */
export const PANEL_MOVE = {
	up: 'up',
	down: 'down',
	left: 'left',
	right: 'right',
} as const;
export type PanelMove = (typeof PANEL_MOVE)[keyof typeof PANEL_MOVE];
type TabLayout = keyof CharacterUi['playTabsHidden'];

export class PanelLayout {
	arranging = $state(false);
	collapsed = $state<Record<string, boolean>>({});
	// two independent column arrays (svelte-dnd-action items need an id)
	columns = $state<{ id: string }[][]>([
		[{ id: 'skills' }, { id: 'spells' }, { id: CHARACTER_PANEL }],
		[{ id: 'attacks' }, { id: 'effects' }, { id: 'actions' }, { id: 'inventory' }],
	]);
	flipDurationMs = 150;

	/** `persist` stores the column layout and `persistCollapsed` the collapsed ids — both onto the
	 *  character's `ui`, which is what makes an arrangement per character rather than per app. `ui`
	 *  reaches the row order too, written in place (it is `$state` on the character, and saving is
	 *  the store's business). */
	constructor(
		private persist: (columns: string[][]) => void = () => {},
		private persistCollapsed: (ids: string[]) => void = () => {},
		private ui: () => CharacterUi | undefined = () => undefined,
	) {}

	toggleArranging = (): void => {
		this.arranging = !this.arranging;
	};

	tabShown = (layout: TabLayout, tab: string): boolean =>
		!this.ui()?.playTabsHidden[layout].includes(tab);

	toggleTabShown = (layout: TabLayout, tab: string): void => {
		const hidden = this.ui()?.playTabsHidden;
		if (!hidden) return;
		hidden[layout] = this.tabShown(layout, tab)
			? [...hidden[layout], tab]
			: hidden[layout].filter((id) => id !== tab);
	};

	toggle = (k: string) => {
		this.collapsed[k] = !this.collapsed[k];
		this.persistCollapsed(Object.keys(this.collapsed).filter((id) => this.collapsed[id] === true));
	};

	/**
	 * Restore which panels this character had collapsed. NOT reconciled against the panel list the way
	 * `restore` reconciles the columns: the same record holds the two sheet SECTIONS (`abilities`,
	 * `combat`), which are not panels and are not in `columns`, so filtering by known panel id would
	 * quietly re-open both of them on every load.
	 */
	restoreCollapsed = (saved?: string[]) => {
		this.collapsed = Object.fromEntries((saved ?? []).map((id) => [id, true]));
	};

	/**
	 * Restore a saved layout (from the character's ui.panelColumns), if any — RECONCILED against the
	 * panels that actually exist, in both directions.
	 *
	 * A layout is saved the first time a character's panels are dragged and then outlives the app that
	 * wrote it. Without this, a panel added later would be invisible forever to every character that
	 * had ever reordered anything (there is no UI to add one back), and a panel since removed would
	 * leave a card with no title and no body. Neither is something a user could fix from the app.
	 */
	restore = (saved?: string[][]) => {
		if (!saved?.length) return;
		const known = new Set(this.columns.flat().map((panel) => panel.id));
		const seen = new Set<string>();
		// a panel that took the place of others stands where the first of them stood
		const kept = saved.map((col) =>
			col
				.map((id) => PANEL_RENAMED[id] ?? id)
				.filter((id) => known.has(id) && !seen.has(id) && seen.add(id))
				.map((id) => ({ id })),
		);
		const added = [...known].filter((id) => !seen.has(id)).map((id) => ({ id }));
		const last = kept[kept.length - 1];
		if (last) last.push(...added);
		this.columns = kept;
	};

	/**
	 * Move one panel with the keyboard — the same reorder the drag performs, for the people the drag
	 * excludes. Arranging your own combat screen had a pointer path and no other, which is
	 * `AGENTS.md` ▸ Reverse states applied to an affordance: a layout a keyboard user did not choose
	 * is one they cannot get back out of.
	 *
	 * Persists through the same callback a finalized drag does, so a keyboard arrangement survives a
	 * reload exactly as a dragged one does.
	 */
	movePanel = (pid: string, dir: PanelMove): void => {
		const ci = this.columns.findIndex((col) => col.some((panel) => panel.id === pid));
		const next = this.columns.map((col) => [...col]);
		const from = next[ci];
		if (!from) return;
		const at = from.findIndex((panel) => panel.id === pid);
		const moving = from[at];
		if (!moving) return;
		if (dir === PANEL_MOVE.up || dir === PANEL_MOVE.down) {
			const to = at + (dir === PANEL_MOVE.up ? -1 : 1);
			const swap = from[to];
			if (!swap) return; // the end of the column — nowhere further to go
			from[to] = moving;
			from[at] = swap;
		} else {
			const target = next[dir === PANEL_MOVE.left ? ci - 1 : ci + 1];
			if (!target) return;
			from.splice(at, 1);
			// same height in the other column, so the panel lands where the eye expects it
			target.splice(Math.min(at, target.length), 0, moving);
		}
		this.columns = next;
		this.persist(this.columns.map((col) => col.map((panel) => panel.id)));
	};

	// svelte-dnd-action: sync each column on drag consider + finalize. Arming the grip is the
	// library's own `dragHandle`/`dragHandleZone` pair, not ours — see PanelCard.
	dndConsider = (ci: number, e: CustomEvent<{ items: { id: string }[] }>) => {
		this.columns[ci] = e.detail.items;
	};
	dndFinalize = (ci: number, e: CustomEvent<{ items: { id: string }[] }>) => {
		this.columns[ci] = e.detail.items;
		this.persist(this.columns.map((col) => col.map((x) => x.id)));
	};

	/**
	 * The order of the rows INSIDE a panel, for the panels whose rows are derived — attacks come from
	 * what you wield, actions from what you can do, so there is no array to reorder and the order is
	 * stored beside them on the character's `ui`. (The inventory needs none of this: its rows are
	 * `build.inventory`, so the array IS the order.)
	 *
	 * Lives here rather than on CombatVM because it is the same concern the columns are: which thing
	 * sits where on this player's screen.
	 */
	rowOrder = (panel: string): string[] | undefined => {
		const ui = this.ui();
		return ui && arrangementOf(ui, playLayout.screen).rowOrder[panel];
	};
	activeColumnTab = (group: readonly string[], visible = group): string => {
		const picked = this.ui()?.columnTabs[group.join(',')];
		return picked && visible.includes(picked) ? picked : (visible[0] ?? '');
	};
	pickColumnTab = (group: readonly string[], tab: string): void => {
		const tabs = this.ui()?.columnTabs;
		if (tabs && group.includes(tab)) tabs[group.join(',')] = tab;
	};
	/** Apply this panel's saved order to the rows it has right now — the one call a panel's list
	 *  makes, so no view-model has to remember both halves of the reconciliation. */
	ordered = <T>(panel: string, rows: readonly T[], idOf: (row: T) => string): T[] =>
		orderRows(
			rows,
			idOf,
			this.rowOrder(panel),
			// a feature just gained stands first, never under the fold of a list arranged before it
			panel === ROW_PANEL.features ? UNNAMED_ROWS.first : UNNAMED_ROWS.last,
		);
	setRowOrder = (panel: string, ids: string[]) => {
		const ui = this.ui();
		if (ui) editableArrangementOf(ui, playLayout.screen).rowOrder[panel] = ids;
	};
	/** The same reorder by keyboard — one step, for the people a drag excludes. */
	moveRow = (panel: string, ids: readonly string[], id: string, by: -1 | 1) =>
		this.setRowOrder(panel, movedOrder(ids, id, by));

	columnGroups = (): readonly (readonly string[])[] => {
		const defaults = playLayout.groups;
		const saved = this.ui()?.compactPanelColumns[String(defaults.length)];
		if (!saved || saved.length !== defaults.length) return defaults;
		const remaining = new Set<string>(defaults.flat());
		const groups = saved.map((group) => group.filter((id) => remaining.delete(id)));
		for (const [index, group] of defaults.entries()) {
			groups[index]?.push(...group.filter((id) => remaining.has(id)));
		}
		return groups;
	};

	setColumnGroups = (groups: string[][], moved: string): void => {
		const ui = this.ui();
		if (!ui) return;
		const previous = this.columnGroups();
		const groupsKey = String(previous.length);
		const active = previous.map((group) => this.activeColumnTab(group));
		for (const group of previous) delete ui.columnTabs[group.join(',')];
		ui.compactPanelColumns[groupsKey] = groups;
		for (const [index, group] of groups.entries()) {
			const selected = group.includes(moved) ? moved : active[index];
			if (selected) this.pickColumnTab(group, selected);
		}
	};
}
