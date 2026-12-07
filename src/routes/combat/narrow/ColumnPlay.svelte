<script lang="ts">
	// The play screen in a desktop window dragged small (`internals/ui.md` ▸ A narrow window): a top
	// that does not scroll — the character in one block, the controls, the turn or the passing of time
	// — the last roll at the bottom, and between them the panels dealt into columns, each a card whose
	// title is its tabs. How many columns stand side by side is the window's to decide.
	import type { Character } from '#lib/character/schema.ts';
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { playLayout, PLAY_LAYOUT } from '../play-layout.svelte';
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

	let { c, s }: { c: Character; s: CharacterSheet } = $props();
	const arranging = $derived(combat.layout.arranging);
	const tabName = (id: string) =>
		$_(`combat.narrow.tab.${id}`, { default: $_(`combat.panel.${id}`) });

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

<div class="column-play">
	<NarrowHead {c} {s} />
	<PlayStrip {c} />

	<PluginNeeds issues={s.deriveIssues} />

	<div class="panes">
		{#each playLayout.groups as group (group.join())}
			{@const visible = arranging
				? group
				: group.filter((id) => combat.layout.tabShown(PLAY_LAYOUT.columns, id))}
			{@const on = combat.layout.activeColumnTab(group, visible)}
			{#if on}
				<section class="pane" data-region aria-labelledby={`pane-tab-${on}`}>
					<div class="pane-tabs" role="tablist">
						{#each visible as pid (pid)}
							<button
								role="tab"
								id={`pane-tab-${pid}`}
								class="pane-tab"
								class:on={pid === on}
								aria-selected={pid === on}
								aria-controls={`pane-body-${group[0] ?? ''}`}
								tabindex={pid === on ? 0 : -1}
								onclick={() => combat.layout.pickColumnTab(group, pid)}
								onkeydown={(e) => walkTabs(e, group, visible, pid)}>{tabName(pid)}</button
							>
						{/each}
					</div>
					<div
						class="pane-body"
						role="tabpanel"
						id={`pane-body-${group[0] ?? ''}`}
						aria-labelledby={`pane-tab-${on}`}
					>
						{#if arranging}<ArrangeTab
								layout={PLAY_LAYOUT.columns}
								id={on}
								name={tabName(on)}
							/>{/if}
						<!-- what the wide screen stands above its panels — the passives, the defenses, the abilities
					     and their saves — is looked up with the skills, as the mock deals it -->
						{#if on === 'skills'}<Abilities {s} /><CombatStrip {s} tiles={false} />{/if}
						<!-- D1: what the character attacks with heads Actions; no column has a tab of its own for it -->
						{#if on === 'actions'}<div class="pane-attacks">
								<PanelCard pid="attacks" {c} {s} asTab />
							</div>{/if}
						<PanelCard pid={on} {c} {s} asTab compactSpells />
					</div>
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
		border-bottom: var(--border-thin) solid var(--color-border);
		/* sideways only: a scroller clips both ways, so a tab hanging even a fraction of a pixel below
		   it (at 125% scaling) grew a vertical scrollbar on every column's head */
		overflow: auto hidden;
	}
	.pane-tab {
		padding: var(--space-2-5) 0 var(--space-2);
		background: transparent;
		border: 0;
		border-bottom: var(--border-thick) solid transparent;
		color: var(--color-text-muted);
		white-space: nowrap;
		cursor: pointer;
	}
	.pane-tab.on {
		color: var(--color-text);
		font-weight: 600;
		border-bottom-color: var(--color-accent);
	}
	/* positioned, so a `.visually-hidden` label (absolute) scrolls inside the column it belongs to; left
	   to the document, those labels stretched it 800px past the window, and anything that scrolls a row
	   into view scrolled the whole screen away from the last roll */
	.pane-body {
		position: relative;
		flex: 1;
		min-height: 0;
		overflow: auto;
		padding: 0 var(--space-3) var(--space-2-5);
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
