<script lang="ts">
	// The narrow layouts' one strip (`internals/ui.md` ▸ A narrow window): the controls
	// and the turn or the passing of time side by side, sliding sideways when the window is too narrow
	// for both rather than taking a second row. On a phone the steps of time wait behind the clock (P36).
	import type { Character } from '#lib/character/schema.ts';
	import Controls from '../blocks/Controls.svelte';
	import Turnbar from '../blocks/Turnbar.svelte';
	import TimeSkip from '../blocks/TimeSkip.svelte';
	import HeadPopover from './HeadPopover.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { toolbarKeys } from '#lib/actions/toolbarKeys.ts';

	let { c, phone = false }: { c: Character; phone?: boolean } = $props();

	let clock = $state<HTMLButtonElement>();
	let timeOpen = $state(false);
</script>

<div
	class="play-strip"
	class:phone
	class:fighting={c.play.inCombat}
	role="toolbar"
	aria-label={$_('combat.arrange.playControls')}
	use:toolbarKeys
>
	<Controls {c} compact {phone} />
	{#if c.play.inCombat}<Turnbar {c} />
	{:else if phone}
		<button
			bind:this={clock}
			type="button"
			class="pill-btn clock"
			aria-label={$_('combat.timeSkip.title')}
			aria-expanded={timeOpen}
			onclick={() => (timeOpen = !timeOpen)}
		>
			<Icon name="timer" size={15} /><Icon name="chevron-down" size={12} />
		</button>
	{:else}<TimeSkip />{/if}
</div>

{#if timeOpen && clock}
	<HeadPopover
		anchor={clock}
		label={$_('combat.timeSkip.title')}
		onclose={() => (timeOpen = false)}
	>
		<div class="time-steps"><TimeSkip /></div>
	</HeadPopover>
{/if}

<style>
	/* one line while it fits; what does not fit takes a second line rather than slipping off the edge,
	   where a rest or the clock behind a concentration save was lost */
	.play-strip {
		flex: none;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1-5) var(--space-2);
	}
	.play-strip > :global(*) {
		flex: none;
	}
	/* the controls' pills flow in the strip itself, so a line fills before the next one starts */
	.play-strip > :global(.controls) {
		display: contents;
	}
	/* in a fight the strip BECOMES the turn (P2, D4): the turn takes a line of its own, at full width.
	   It is a size container, which has no width of its own to give, so it must be handed one */
	.play-strip.fighting > :global(.turnbar) {
		flex: 1 1 100%;
	}
	/* the round is what a turn line is FOR; Next stands at the far end, under the thumb */
	.play-strip.fighting :global(.turnbar .bar-label) {
		display: inline;
	}
	.play-strip.fighting :global(.turnbar) {
		gap: var(--space-1);
	}
	/* the clock stands at the far end, as the mock draws it */
	.clock {
		margin-inline-start: auto;
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		align-self: stretch;
	}
	/* one line, as the mock draws it: the controls and the steps side by side, without the bar's own
	   frame and title, which a wide screen needs to tell its bars apart and one strip does not */
	.play-strip :global(.combat-bar),
	.time-steps :global(.combat-bar) {
		margin-bottom: 0;
		padding: 0;
		background: transparent;
		border: 0;
		min-height: 0;
	}
	.play-strip :global(.bar-label),
	.time-steps :global(.bar-label) {
		display: none;
	}
	.time-steps :global(.combat-bar) {
		flex-wrap: wrap;
		gap: var(--space-1-5);
	}
	.play-strip :global(.controls .spacer) {
		display: none;
	}
	/* the mock's pills: words without their glyphs, and less air, so the line fits a third of a screen */
	.play-strip :global(.toggle) {
		gap: var(--space-1);
		padding: var(--space-1) var(--space-2);
	}
	.play-strip :global(.toggle > svg) {
		display: none;
	}
	.play-strip :global(.controls),
	.play-strip :global(.combat-bar) {
		gap: var(--space-1-5);
	}
</style>
