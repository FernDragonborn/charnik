<script lang="ts">
	// The play screen under a finger (`internals/ui.md` ▸ A narrow window,
	// `design-preview/narrow-combat-variants.html`): the character in one block on top, the controls
	// under it, one tab's content between, the last roll above the tab bar, and the tab bar under the
	// thumb. A tab with nothing in it is not drawn (P8).
	import type { Character } from '#lib/character/schema.ts';
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { _ } from '#lib/i18n/index.ts';
	import NarrowHead from './NarrowHead.svelte';
	import PlayStrip from './PlayStrip.svelte';
	import Playbar from '../blocks/Playbar.svelte';
	import { CHARACTER_PANEL } from '../character-panel';
	import PanelCard from '../blocks/PanelCard.svelte';
	import CombatStrip from '../blocks/CombatStrip.svelte';
	import Abilities from '../blocks/Abilities.svelte';
	import PluginNeeds from '#lib/components/PluginNeeds.svelte';
	import { combat } from '../combat-view-model.svelte';
	import { PLAY_LAYOUT } from '../play-layout.svelte';
	import { walkInlineOptions } from '#lib/util/option-walk.ts';
	import ArrangeTab from './ArrangeTab.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { ui } from '#lib/stores/ui.svelte.ts';
	import { pullToReveal } from '#lib/actions/pullToReveal.ts';
	import { swipeSideways, type SwipeStep } from '#lib/actions/swipeSideways.ts';

	let { c, s }: { c: Character; s: CharacterSheet } = $props();

	// the app's top bar waits above the sheet: the maintainer's call, the way a chat app hides its archive
	let body = $state<HTMLDivElement>();
	$effect(() => {
		ui.topbarTucked = true;
		return () => {
			ui.topbarTucked = false;
			ui.topbarPulled = false;
			ui.topbarPull = 0;
		};
	});
	const pull = {
		scroller: () => body,
		onPull: (distance: number) => (ui.topbarPull = distance),
		onRelease: (committed: boolean) => {
			ui.topbarPull = 0;
			if (committed) ui.topbarPulled = true;
		},
	};

	/** The tabs, in the mock's order, and the panels each one shows. Mine is the character's own set:
	 *  the six abilities over whatever they pinned (P1). */
	const MINE = 'mine';
	const SPELLS = 'spells';
	const SKILLS = 'skills';
	const TABS = [
		{ id: MINE, panels: ['mine'], icon: 'star' },
		{ id: 'actions', panels: ['actions'], icon: 'swords' },
		{ id: SPELLS, panels: ['spells'], icon: 'sparkles' },
		{ id: SKILLS, panels: ['skills'], icon: 'list' },
		{ id: 'items', panels: ['inventory'], icon: 'backpack' },
		{ id: 'bio', panels: [CHARACTER_PANEL], icon: 'user-round' },
	] as const;
	type TabId = (typeof TABS)[number]['id'];

	const arranging = $derived(combat.layout.arranging);
	const tabs = $derived(
		TABS.filter(
			({ id }) =>
				(id !== SPELLS || s.spellcasting.classes.length > 0) &&
				(arranging || id === MINE || combat.layout.tabShown(PLAY_LAYOUT.phone, id)),
		),
	);
	const barShown = $derived(tabs.length > 1);
	let picked = $state<TabId>(MINE);
	const on = $derived(tabs.find((tab) => tab.id === picked) ?? tabs[0]);
	const panelsShown = $derived(on?.panels ?? []);
	/** How far the tab scrolls before the head becomes its one line. */
	const SLIM_AFTER_PX = 24;
	let scrolled = $state(false);
	$effect(() => {
		// a new tab starts at its top, with the whole head
		void on?.id;
		scrolled = false;
	});
	const tabName = (id: TabId) => $_(`combat.phone.tab.${id}`);
	const tabId = (id: TabId) => `phone-tab-${id}`;

	/** A swipe across the tab steps to its neighbour, as the arrows walk the bar; not while arranging,
	 *  where a sideways stroke is a drag. */
	function stepTab(step: SwipeStep): void {
		if (arranging) return;
		const at = tabs.findIndex(({ id }) => id === on?.id);
		const next = tabs[at + step];
		if (next) picked = next.id;
	}

	function walkTabs(event: KeyboardEvent, current: TabId): void {
		walkInlineOptions(event, {
			ids: tabs.map(({ id }) => id),
			previewId: current,
			onpreview: (next) => {
				const nextTab = tabs.find(({ id }) => id === next);
				if (!nextTab) return;
				picked = nextTab.id;
				document.getElementById(tabId(picked))?.focus();
			},
		});
	}
</script>

<div class="phone-play" use:pullToReveal={pull}>
	<NarrowHead {c} {s} arrangeTab={on ? tabName(on.id) : ''} phone {scrolled} />
	<!-- out of a fight the strip waits behind the head's rest button; in one it is the turn -->
	{#if !arranging && c.play.inCombat}<div class="phone-strip"><PlayStrip {c} phone /></div>{/if}
	<PluginNeeds issues={s.deriveIssues} />

	<div
		bind:this={body}
		onscroll={() => {
			if (!body) return;
			if (body.scrollTop > 0) ui.topbarPulled = false;
			// two thresholds, so a head that shrinks and lets the page fit does not flicker back
			if (body.scrollTop > SLIM_AFTER_PX) scrolled = true;
			else if (body.scrollTop === 0) scrolled = false;
		}}
		class="phone-body"
		use:swipeSideways={stepTab}
		role="tabpanel"
		id="phone-body"
		data-region
		aria-labelledby={barShown && on ? tabId(on.id) : undefined}
		aria-label={!barShown && on ? tabName(on.id) : undefined}
	>
		{#if arranging && on && on.id !== MINE}
			<ArrangeTab layout={PLAY_LAYOUT.phone} id={on.id} name={tabName(on.id)} />
		{/if}
		<!-- P4: the six abilities, their skills under them, and what is looked up last at the foot -->
		{#if on?.id === SKILLS || (on?.id === MINE && !arranging)}<Abilities {s} compact />{/if}
		{#each panelsShown as pid (pid)}
			<div class="phone-panel"><PanelCard {pid} {c} {s} asTab phone /></div>
		{/each}
		{#if on?.id === SKILLS}<div class="phone-foot"><CombatStrip {s} tiles={false} /></div>{/if}
	</div>

	{#if !arranging}<div class="phone-last"><Playbar withDice phone /></div>{/if}

	{#if barShown}<div
			class="phone-tabs"
			data-bottom-bar
			role="tablist"
			data-region
			aria-label={$_('combat.phone.tabs')}
		>
			{#each tabs as tab (tab.id)}
				<button
					role="tab"
					id={tabId(tab.id)}
					class="phone-tab"
					class:on={tab.id === on?.id}
					aria-selected={tab.id === on?.id}
					aria-controls="phone-body"
					tabindex={tab.id === on?.id ? 0 : -1}
					onclick={() => (picked = tab.id)}
					onkeydown={(event) => walkTabs(event, tab.id)}
					aria-label={tabName(tab.id)}
				>
					<Icon name={tab.icon} size={21} />
				</button>
			{/each}
		</div>{/if}
</div>

<style>
	/* the window's height: only the tab's content scrolls, the tab bar stays under the thumb */
	.phone-play {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		height: 100%;
		min-height: 24rem;
	}
	.phone-body {
		padding-inline: var(--space-3);
		flex: 1;
		min-height: 0;
		overflow: auto;
		overscroll-behavior-y: contain;
	}
	/* the effects stay one line, as the mock draws them: they slide sideways, and the count of what
	   is out of sight and the way in stay at the end (P27) */
	.phone-play :global(.narrow-head .chips) {
		flex-wrap: nowrap;
		overflow-x: auto;
		padding-block: var(--space-1);
	}
	/* its padding is surface too, so a chip half under it ends at a gap rather than as a sliver */
	.phone-play :global(.narrow-head .chips-end) {
		position: sticky;
		inset-inline-end: 0;
		padding-inline-start: var(--space-2);
		background: var(--color-surface);
	}
	.phone-panel + .phone-panel,
	.phone-foot {
		margin-top: var(--space-3);
	}
	.phone-last,
	.phone-strip {
		flex: none;
		padding-inline: var(--space-3);
	}
	.phone-last :global(.playbar),
	.phone-last :global(.last-roll) {
		width: 100%;
	}
	.phone-tabs {
		flex: none;
		display: flex;
		border-top: var(--border-thin) solid var(--color-border);
		background: var(--color-surface);
	}
	/* the bar is the character's tabs, each a finger's width at least (P8). The free space is shared
	   out over the words' own widths rather than in equal cells, so a long word such as "Предмети"
	   keeps a gap to its neighbour at 320 */
	/* the mock's tab: its glyph over its name */
	.phone-tab {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		flex: 1 1 0;
		min-width: var(--size-touch);
		min-height: var(--size-touch);
		padding: var(--space-2) var(--space-1);
		background: transparent;
		border: 0;
		border-top: var(--border-thick) solid transparent;
		color: var(--color-text-muted);
		font-size: var(--font-size-xs);
		cursor: pointer;
	}
	.phone-tab.on {
		color: var(--color-text);
		font-weight: 600;
		border-top-color: var(--color-accent);
	}
</style>
