<script lang="ts">
	// The play screen in a desktop window dragged small (`internals/ui.md` ▸ A narrow window): a top
	// that does not scroll — the character in one block, the controls, the turn or the passing of time
	// — the last roll at the bottom, and between them the panels dealt into columns, each a card whose
	// title is its tabs. How many columns stand side by side is the window's to decide.
	import type { Character } from '#lib/character/schema.ts';
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { tick } from 'svelte';
	import {
		dragHandle,
		dragHandleZone,
		SHADOW_ITEM_MARKER_PROPERTY_NAME,
		type DndEvent,
	} from 'svelte-dnd-action';
	import { isContextMenuKey } from '#lib/actions/contextAct.ts';
	import { dragMotion, touchHoldMs, NO_LIBRARY_TAB_STOPS } from '#lib/actions/dragMotion.ts';
	import { outOfTabOrder } from '#lib/actions/outOfTabOrder.ts';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import { markTight } from '#lib/actions/markTight.ts';
	import { pointerHint } from '#lib/actions/provenance.ts';
	import type { RowMenuAct } from '#lib/combat/row-menu.ts';
	import { movedOrder } from '#lib/combat/row-order.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { PLAY_LAYOUT } from '../play-layout.svelte';
	import { combat } from '../combat-view-model.svelte';
	import { walkInlineOptions } from '#lib/util/option-walk.ts';
	import NarrowHead from './NarrowHead.svelte';
	import PlayStrip from './PlayStrip.svelte';
	import Playbar from '../blocks/Playbar.svelte';
	import PanelCard from '../blocks/PanelCard.svelte';
	import CombatStrip from '../blocks/CombatStrip.svelte';
	import Abilities from '../blocks/Abilities.svelte';
	import PluginNeeds from '#lib/components/PluginNeeds.svelte';
	import ArrangeTab from './ArrangeTab.svelte';
	import { CHARACTER_PANEL } from '../character-panel';

	let { c, s }: { c: Character; s: CharacterSheet } = $props();
	const arranging = $derived(combat.layout.arranging);
	const groups = $derived(combat.layout.columnGroups());
	const tabName = (id: string) =>
		$_(`combat.narrow.tab.${id}`, { default: $_(`combat.panel.${id}`) });
	/** What a tab is drawn as where its column has no room for every name. */
	const TAB_ICON: Record<string, IconName> = {
		mine: 'star',
		actions: 'swords',
		spells: 'sparkles',
		inventory: 'backpack',
		skills: 'list-checks',
		effects: 'activity',
		[CHARACTER_PANEL]: 'user-round',
	};
	const columnName = (index: number) =>
		$_('combat.arrange.column', { values: { number: index + 1 } });

	type TabItem = { id: string; [SHADOW_ITEM_MARKER_PROPERTY_NAME]?: boolean };
	let draft = $state.raw<{ base: typeof groups; items: TabItem[][] }>();
	const tabItems: TabItem[][] = $derived(
		arranging && draft?.base === groups
			? draft.items
			: groups.map((group) =>
					group
						.filter((id) => arranging || combat.layout.tabShown(PLAY_LAYOUT.columns, id))
						.map((id) => ({ id })),
				),
	);

	function previewDrop(index: number, event: CustomEvent<DndEvent<TabItem>>): void {
		const items = tabItems.slice();
		items[index] = event.detail.items;
		draft = { base: groups, items };
	}

	async function finishDrop(index: number, event: CustomEvent<DndEvent<TabItem>>): Promise<void> {
		previewDrop(index, event);
		const base = groups;
		await tick();
		// A cross-column drop finalizes both zones in the same turn.
		if (!arranging || !draft || draft.base !== groups || groups !== base) return;
		const next = draft.items.map((items) => items.map(({ id }) => id));
		draft = undefined;
		combat.layout.setColumnGroups(next, event.detail.info.id);
	}

	async function placeTab(next: string[][], id: string): Promise<void> {
		combat.layout.setColumnGroups(next, id);
		await tick();
		document.getElementById(`pane-tab-${id}`)?.focus();
	}

	function openTabMenu(event: Event, column: number, id: string): void {
		event.preventDefault();
		const group = groups[column];
		if (!group) return;
		const position = group.indexOf(id);
		const acts: RowMenuAct[] = [];
		for (const by of [-1, 1] as const) {
			if (!group[position + by]) continue;
			acts.push({
				label: $_(by < 0 ? 'combat.arrange.moveEarlier' : 'combat.arrange.moveLater'),
				run: () =>
					void placeTab(
						groups.map((ids, index) => (index === column ? movedOrder(ids, id, by) : [...ids])),
						id,
					),
			});
		}
		for (const [target, names] of groups.entries()) {
			if (target === column) continue;
			acts.push({
				label: $_('combat.arrange.moveToColumn', { values: { number: target + 1 } }),
				run: () =>
					void placeTab(
						groups.map((ids, index) =>
							index === target ? [...names, id] : ids.filter((tab) => tab !== id),
						),
						id,
					),
			});
		}
		combat.menus.openRowMenu({ title: tabName(id), acts }, event);
	}

	function walkTabs(
		event: KeyboardEvent,
		group: readonly string[],
		visible: readonly string[],
		tab: string,
	): void {
		walkInlineOptions(event, {
			ids: visible,
			previewId: tab,
			onpreview: (choice) => {
				combat.layout.pickColumnTab(group, choice);
				document.getElementById(`pane-tab-${choice}`)?.focus();
			},
		});
	}
</script>

{#snippet tabFace(id: string)}
	<span class="tab-icon"><Icon name={TAB_ICON[id] ?? 'circle'} size={18} /></span><span
		class="tab-name"
	>
		{tabName(id)}
	</span>
{/snippet}

<div class="column-play">
	<NarrowHead {c} {s} />
	<PlayStrip {c} />

	<PluginNeeds issues={s.deriveIssues} />

	<div class="panes">
		{#each groups as group, column (column)}
			{@const visible = arranging
				? group
				: group.filter((id) => combat.layout.tabShown(PLAY_LAYOUT.columns, id))}
			{@const on = combat.layout.activeColumnTab(group, visible)}
			{#if on || arranging}
				<section class="pane" data-region aria-label={columnName(column)}>
					<div
						class="pane-tabs"
						class:arranging
						role="tablist"
						aria-label={columnName(column)}
						use:markTight
						use:dragMotion={arranging}
						use:dragHandleZone={{
							items: tabItems[column] ?? [],
							type: 'compact-panel',
							dragDisabled: !arranging,
							...NO_LIBRARY_TAB_STOPS,
							autoAriaDisabled: true,
							delayTouchStart: touchHoldMs(),
							dropTargetStyle: {},
							useCursorForDetection: true,
							morphDisabled: true,
						}}
						onconsider={(event) => previewDrop(column, event)}
						onfinalize={(event) => {
							void finishDrop(column, event);
						}}
					>
						{#each tabItems[column] ?? [] as item (item.id)}
							{@const pid = item.id}
							<div
								class="pane-tab-item"
								role="presentation"
								data-is-dnd-shadow-item-hint={item[SHADOW_ITEM_MARKER_PROPERTY_NAME]}
							>
								{#if item[SHADOW_ITEM_MARKER_PROPERTY_NAME]}
									<span class="pane-tab" aria-hidden="true">{@render tabFace(pid)}</span>
								{:else}
									{#if arranging}
										<span class="pane-tab-grip" aria-hidden="true" use:dragHandle use:outOfTabOrder>
											<Icon name="grip-vertical" size={14} />
										</span>
									{/if}
									<button
										role="tab"
										id={`pane-tab-${pid}`}
										class="pane-tab"
										class:on={pid === on}
										use:pointerHint={pid === on && !arranging ? undefined : tabName(pid)}
										aria-selected={pid === on}
										aria-controls={`pane-body-${column}`}
										tabindex={pid === on ? 0 : -1}
										onclick={() => combat.layout.pickColumnTab(group, pid)}
										oncontextmenu={(event) => {
											if (arranging) openTabMenu(event, column, pid);
										}}
										onkeydown={(event) => {
											if (arranging && isContextMenuKey(event)) openTabMenu(event, column, pid);
											else walkTabs(event, group, visible, pid);
										}}
									>
										{@render tabFace(pid)}
									</button>
								{/if}
							</div>
						{/each}
					</div>
					{#if on}
						<div
							class="pane-body scroll-steady"
							role="tabpanel"
							id={`pane-body-${column}`}
							aria-labelledby={`pane-tab-${on}`}
						>
							{#if arranging}<ArrangeTab
									layout={PLAY_LAYOUT.columns}
									id={on}
									name={tabName(on)}
									onMove={(event) => openTabMenu(event, column, on)}
								/>{/if}
							<!-- what the wide screen stands above its panels — the passives, the defenses, the abilities
					     and their saves — is looked up with the skills, as the mock deals it -->
							{#if on === 'skills'}<Abilities {s} /><CombatStrip {s} tiles={false} />{/if}
							<!-- what the character attacks with heads Actions; no column has a tab
							     of its own for it -->
							{#if on === 'actions'}<div class="pane-attacks">
									<PanelCard pid="attacks" {c} {s} asTab />
								</div>{/if}
							<PanelCard pid={on} {c} {s} asTab column />
						</div>
					{/if}
				</section>
			{/if}
		{/each}
	</div>

	<div class="column-last"><Playbar withDice /></div>
</div>

<style>
	/* the whole play screen is the window's height: only the columns scroll, each on its own */
	.column-play {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		height: 100%;
		min-height: 24rem;
	}
	.panes {
		flex: 1;
		min-height: 0;
		display: flex;
		gap: var(--space-1-5);
	}
	.pane {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-lg);
		overflow: hidden;
	}
	.pane-tabs {
		flex: none;
		display: flex;
		gap: var(--space-3);
		padding: 0 var(--space-3);
		min-block-size: var(--size-touch);
		border-bottom: var(--border-thin) solid var(--color-border);
		/* clipped, never scrolled: where the names do not fit, `data-tight` below makes room for them */
		overflow: hidden;
	}
	.pane-tab-item {
		position: relative;
		display: flex;
		align-items: stretch;
		flex: none;
	}
	.pane-tab-grip {
		display: grid;
		place-items: center;
		min-inline-size: var(--size-5);
		color: var(--color-text-muted);
		cursor: grab;
	}
	@media (--finger) {
		.pane-tab-grip {
			min-inline-size: var(--size-8);
		}
	}
	.pane-tab {
		padding: var(--space-2-5) 0 var(--space-2);
		background: transparent;
		border: 0;
		border-bottom: var(--border-thick) solid transparent;
		color: var(--color-text-muted);
		white-space: nowrap;
		cursor: pointer;
		outline-offset: calc(-1 * var(--border-thick));
	}
	/* one line whatever the width: the open tab keeps its name, the others are their icons, with the
	   name in the hint and for a screen reader */
	.tab-icon {
		display: none;
	}
	.pane-tabs:global([data-tight]) {
		gap: 0;
		padding-inline: var(--space-1);
	}
	:global([data-tight]) .pane-tab {
		min-inline-size: var(--size-8);
		padding-inline: var(--space-2);
	}
	:global([data-tight]) .pane-tab:not(.on) .tab-icon,
	.arranging:global([data-tight]) .tab-icon {
		display: grid;
		place-items: center;
	}
	/* with a grip beside every tab there is no room for a name at all, and the line under the tabs
	   names the open one */
	:global([data-tight]) .pane-tab:not(.on) .tab-name,
	.arranging:global([data-tight]) .tab-name {
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	:global([data-tight]) .pane-tab-item:has(.on) {
		flex: 0 1 auto;
		min-inline-size: 0;
	}
	:global([data-tight]) .pane-tab.on {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.pane-tab.on {
		color: var(--color-text);
		font-weight: 600;
		border-bottom-color: var(--color-accent);
	}
	/* positioned, so a `.visually-hidden` label (absolute) scrolls inside the column it belongs
	   to; left to the document, those labels would stretch it past the window, and anything that
	   scrolls a row into view would scroll the whole screen away from the last roll */
	.pane-body {
		position: relative;
		flex: 1;
		min-height: 0;
		overflow: hidden auto;
		padding: 0 var(--space-3) var(--space-2-5);
		/* what a row hangs outside itself stays inside this padding, which is less than a card's */
		--row-hang: var(--space-2-5);
	}
	.pane-attacks {
		margin-bottom: var(--space-3);
	}
	.column-last {
		flex: none;
	}
	.column-last :global(.playbar),
	.column-last :global(.last-roll) {
		width: 100%;
	}
</style>
