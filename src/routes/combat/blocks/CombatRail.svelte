<script lang="ts">
	// The wide desktop's rail (`work/play-layout.md` ▸ COMBAT-RAIL, C): the character's head over the
	// roll log, beside a body that scrolls on its own. Neither part leaves the screen when the panels
	// scroll; the border between them is the player's to move.
	import type { Character } from '#lib/character/schema.ts';
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import Hero from './Hero.svelte';
	import Controls from './Controls.svelte';
	import Turnbar from './Turnbar.svelte';
	import TimeSkip from './TimeSkip.svelte';
	import Playbar from './Playbar.svelte';
	import RailSplitter from './RailSplitter.svelte';
	import RollLog from '../menus/RollLog.svelte';

	let { c, s }: { c: Character; s: CharacterSheet } = $props();
	let head = $state<HTMLElement | null>(null);
	let rail = $state<HTMLElement | null>(null);
</script>

<aside class="combat-rail" bind:this={rail} aria-label={$_('combat.rail.label')}>
	<div
		class="rail-head"
		bind:this={head}
		style:flex-basis={app.railHeadHeight === null ? null : `${app.railHeadHeight}px`}
	>
		<Hero {c} {s} inRail />
		<Controls {c} />
		<div class="rail-status" data-region>
			{#if c.play.inCombat}
				<Turnbar {c} />
			{:else}
				<TimeSkip />
			{/if}
			<Playbar withLogCue={false} />
		</div>
	</div>
	<RailSplitter {head} {rail} />
	<section class="rail-log" data-region aria-label={$_('combat.log.rollLog')}>
		<RollLog />
	</section>
</aside>

<style>
	.combat-rail {
		position: relative;
		display: flex;
		flex-direction: column;
		min-height: 0;
		height: 100%;
		border-inline-start: var(--border-thin) solid var(--color-border);
		background: var(--color-surface);
	}
	.rail-head,
	.rail-log {
		position: relative;
	}
	.rail-head {
		/* its own height until the border is moved; then the moved height, scrolling inside it */
		flex: 0 0 auto;
		min-height: 0;
		overflow: auto;
		padding: var(--space-4) var(--space-4) var(--space-3);
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.rail-status {
		display: flex;
		flex-direction: column;
		gap: var(--space-2-5);
	}
	.rail-status > :global(*),
	.rail-status :global(.last-roll) {
		width: 100%;
	}
	/* the rail is narrower than the strip the bar was drawn for: its steps wrap instead of running out */
	.rail-status > :global(.combat-bar) {
		margin-bottom: 0;
		flex-wrap: wrap;
		height: auto;
	}
	.rail-log {
		flex: 1 1 0;
		min-height: 0;
		overflow: auto;
		padding: 0 var(--space-2) var(--space-2);
	}
</style>
