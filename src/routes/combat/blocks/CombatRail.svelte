<script lang="ts">
	// The wide desktop's rail (`internals/ui.md` ▸ Panels): the character's head and Mine over the
	// roll log, beside a body that scrolls on its own. Neither part leaves the screen when the panels
	// scroll; the border between Mine and the log is the player's to move (M2).
	import type { Character } from '#lib/character/schema.ts';
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import Hero from './Hero.svelte';
	import Controls from './Controls.svelte';
	import Turnbar from './Turnbar.svelte';
	import TimeSkip from './TimeSkip.svelte';
	import Playbar from './Playbar.svelte';
	import RailSplitter, { KEEP_PX } from './RailSplitter.svelte';
	import RollLog from '../menus/RollLog.svelte';
	import MinePanel from './MinePanel.svelte';

	let { c, s }: { c: Character; s: CharacterSheet } = $props();
	let head = $state<HTMLElement | null>(null);
	let rail = $state<HTMLElement | null>(null);
	let ordering = $state(false);
</script>

<aside
	class="combat-rail"
	bind:this={rail}
	aria-label={$_('combat.rail.label')}
	style:--rail-log-keep="{KEEP_PX}px"
>
	<div
		class="rail-head scroll-steady"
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
			<Playbar logInSight />
		</div>
		<section class="rail-mine" data-region aria-labelledby="rail-mine-heading">
			<div class="rail-mine-head">
				<h2 id="rail-mine-heading" class="eyebrow">{$_('combat.panel.mine')}</h2>
				<!-- the wide desktop has no Arrange mode of its own: Mine's order is set here -->
				<button
					type="button"
					class="pill-btn"
					class:accent={ordering}
					aria-pressed={ordering}
					onclick={() => (ordering = !ordering)}
				>
					{$_(ordering ? 'combat.arrange.done' : 'combat.arrange.start')}
				</button>
			</div>
			<MinePanel {s} {ordering} />
		</section>
	</div>
	<RailSplitter {head} {rail} />
	<section class="rail-log scroll-steady" data-region aria-label={$_('combat.log.rollLog')}>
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
		/* a share of the rail until the border is moved, then the moved height — either one giving way to
		   the log's least when the window is shorter. Never the height of what is in it: a row pinned to
		   Mine or a save owed scrolls inside, and the border stays where it was */
		flex: 0 1 75%;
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
	.rail-status > :global(.combat-bar) {
		margin-bottom: 0;
	}
	/* the rail is narrower than the strip the time steps were drawn for, so they wrap. The turn bar
	   does not: it narrows its own controls and is one line at every width */
	.rail-status > :global(.combat-bar:not(.turnbar)) {
		flex-wrap: wrap;
		height: auto;
	}
	.rail-mine {
		padding-top: var(--space-3);
		border-top: var(--border-thin) solid var(--color-border);
	}
	.rail-mine-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		margin-bottom: var(--space-2);
	}
	.rail-mine h2 {
		margin: 0;
	}
	.rail-log {
		flex: 1 1 0;
		min-height: var(--rail-log-keep);
		overflow: auto;
		padding: 0 var(--space-2) var(--space-2);
	}
</style>
