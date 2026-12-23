<script lang="ts">
	// The play screen under a finger (`internals/ui.md` ▸ A narrow window,
	// `design-preview/narrow-combat-variants.html`): the character in one block on top, the controls
	// under it, one tab's content between, the last roll above the tab bar, and the tab bar under the
	// thumb. A tab with nothing in it is not drawn (P8).
	import type { Character } from '#lib/character/schema.ts';
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { _ } from '#lib/i18n/index.ts';
	import NarrowHead from './NarrowHead.svelte';
	import OwedSave from '../blocks/OwedSave.svelte';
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
	import { app } from '#lib/stores/app.svelte.ts';
	import { PLAY_MENU, TAB_NAMES } from '#lib/util/phone-screen.ts';
	import { pullToReveal } from '#lib/actions/pullToReveal.ts';
	import { swipeSideways, type SwipeStep } from '#lib/actions/swipeSideways.ts';
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';

	let { c, s }: { c: Character; s: CharacterSheet } = $props();

	// The app's top bar waits above the sheet, the way a chat app hides its archive: at the tab's top
	// a finger draws it down out of the screen's edge, and it follows the finger; let go past half its
	// height it settles open, short of that it slips back. Open, it leaves as the tab scrolls, in step
	// with the scroll. Every move is the finger's own, so nothing jumps with the system's animations off.
	let body = $state<HTMLDivElement>();
	$effect(() => {
		ui.topbarTucked = app.playMenu !== PLAY_MENU.pinned;
		return () => {
			ui.topbarTucked = false;
			ui.topbarPulled = false;
			ui.topbarPull = 0;
		};
	});
	const barHeight = (): number =>
		document.querySelector<HTMLElement>('header.topbar')?.offsetHeight ?? 0;
	// the bar's shown height: set at once while a finger or the scroll moves it, eased only for the
	// short settle after a finger lets go — the end of the finger's own move, so it stays with the
	// system's animations off, where a snap would be the jump
	const SETTLE = { duration: 180, easing: cubicOut };
	const shown = new Tween(0, SETTLE);
	const AT_ONCE = { duration: 0 };
	$effect(() => {
		ui.topbarPull = shown.current;
	});
	const pull = {
		scroller: () => body,
		onPull: (distance: number) => {
			if (ui.topbarTucked && !ui.topbarPulled)
				void shown.set(Math.min(distance, barHeight()), AT_ONCE);
		},
		onRelease: () => {
			if (!ui.topbarTucked || ui.topbarPulled) return;
			const full = barHeight();
			const open = shown.current >= full / 2;
			ui.topbarPulled = open;
			void shown.set(open ? full : 0);
		},
	};
	function followScroll(top: number): void {
		if (!ui.topbarPulled) return;
		const left = Math.max(0, barHeight() - top);
		void shown.set(left, AT_ONCE);
		if (left === 0) ui.topbarPulled = false;
	}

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
	// The head scrolls with the tab until only its one line is left in sight, which then stays: how
	// far it travels is its height less that line's, and how far along it is fades the line in.
	let headHeight = $state(0);
	let slimHeight = $state(0);
	let scrollTop = $state(0);
	const travel = $derived(arranging ? 0 : Math.max(0, headHeight - slimHeight));
	const collapse = $derived(travel ? Math.min(1, scrollTop / travel) : 0);
	$effect(() => {
		// a new tab starts at its top, with the whole head
		void on?.id;
		if (body) body.scrollTop = 0;
	});
	const tabName = (id: TabId) => $_(`combat.phone.tab.${id}`);
	const tabNamesShown = $derived(app.tabNames !== TAB_NAMES.hidden);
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
	<div
		bind:this={body}
		onscroll={() => {
			if (!body) return;
			scrollTop = body.scrollTop;
			followScroll(scrollTop);
		}}
		class="phone-scroller scroll-steady"
		use:swipeSideways={stepTab}
	>
		<div class="phone-top" style:top="{-travel}px" style:--head-collapse={collapse}>
			<div bind:offsetHeight={headHeight}>
				<NarrowHead
					{c}
					{s}
					arrangeTab={on ? tabName(on.id) : ''}
					phone
					collapsed={collapse >= 1}
					bind:slimHeight
					onexpand={() => body?.scrollTo({ top: 0 })}
				/>
			</div>
			<div class="phone-owed"><OwedSave /></div>
			<!-- out of a fight the strip waits behind the head's rest button; in one it is the turn -->
			{#if !arranging && c.play.inCombat}<div class="phone-strip"><PlayStrip {c} phone /></div>{/if}
		</div>
		<PluginNeeds issues={s.deriveIssues} />

		<div
			class="phone-body"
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
					{#if tabNamesShown}<span class="tab-name">{tabName(tab.id)}</span>{/if}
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
	.phone-owed:not(:empty) {
		padding: var(--space-1-5) var(--space-2);
		background: var(--color-surface);
	}
	.phone-scroller {
		flex: 1;
		min-height: 0;
		overflow: auto;
		overscroll-behavior-y: contain;
	}
	/* the head and, in a fight, the turn: they scroll away with the tab until the head's one line is
	   all that is left (`top` is minus the head's travel), and that stays */
	.phone-top {
		position: sticky;
		z-index: 1;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding-block-end: var(--space-2);
		background: var(--color-bg);
	}
	/* its own stacking: a row's raised controls (a spell's prepare pip, its uses) rank only among the
	   tab's rows, never over the sticky head they scroll under */
	.phone-body {
		isolation: isolate;
		padding-inline: var(--space-3);
	}
	/* the effects stay one line, as the mock draws them: they slide sideways, and the count of what
	   is out of sight and the way in stay at the end (P27) */
	.phone-play :global(.narrow-head .chips) {
		flex-wrap: nowrap;
	}
	/* the end stands beside what scrolls, never pinned inside it: WebKit pins an inline end inside a
	   right-to-left scroller to the wrong side */
	.phone-play :global(.narrow-head .chips-scroll) {
		display: flex;
		flex: 0 1 auto;
		gap: var(--space-1);
		min-inline-size: 0;
		overflow-x: auto;
		padding-block: var(--space-1);
	}
	.phone-play :global(.narrow-head .chips-end) {
		flex: none;
		padding-block: var(--space-1);
		padding-inline-start: var(--space-1);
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
	/* the bar is the character's tabs, each a finger's width at least (P8), its glyph over its name. The
	   free space is shared out over the words' own widths rather than in equal cells, so a long word
	   such as "Предмети" keeps a gap to its neighbour at 320 */
	.phone-tab {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		flex: 1 1 auto;
		gap: var(--space-0-5);
		min-width: var(--size-touch);
		min-height: var(--size-touch);
		padding: var(--space-1-5) var(--space-0-5);
		background: transparent;
		border: 0;
		border-top: var(--border-thick) solid transparent;
		color: var(--color-text-muted);
		/* six words share the window's width, so past it a larger text size stops growing them */
		font-size: min(var(--font-size-xs), 3.1vw);
		cursor: pointer;
	}
	.tab-name {
		max-inline-size: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		line-height: 1.2;
	}
	.phone-tab.on {
		color: var(--color-text);
		font-weight: 600;
		border-top-color: var(--color-accent);
	}
</style>
