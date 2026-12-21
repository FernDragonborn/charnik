<script lang="ts">
	// B19: out-of-combat "pass time" bar. In combat, Next turn advances the round + expires timed
	// effects; OUT of combat the round is frozen, so a round-timed buff (a 10-round Bless) would hang
	// until a rest. This lets the user skip a round / minute / 10 min / hour (1 round = 6 s) and expire
	// whatever timed out. ALWAYS offered out of combat: passing time moves the round counter whether or
	// not something is ticking, and a bar that came and went with the player's buffs was a control they
	// could not reach for when they wanted it.
	import Icon from '#lib/components/Icon.svelte';
	import { provenance } from '#lib/actions/provenance.ts';
	import { combat } from '../combat-view-model.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { table } from '../../table/table-view-model.svelte';

	// key → rounds (1 round = 6 s → 1 min = 10 rd, 10 min = 100 rd, 1 hr = 600 rd). The step is the
	// app's own vocabulary, and its abbreviation is not "rd" in every language
	const STEPS = [
		['combat.timeSkip.round', 1, 'combat.timeSkip.roundBack'],
		['combat.timeSkip.minute', 10, 'combat.timeSkip.minuteBack'],
		['combat.timeSkip.tenMinutes', 100, 'combat.timeSkip.tenMinutesBack'],
		['combat.timeSkip.hour', 600, 'combat.timeSkip.hourBack'],
	] as const;
	/** The step a press back would take back, named as the step it was. */
	const backStep = $derived(STEPS.find(([, rounds]) => rounds === combat.lastTimeStep));
	/** While a GM's request widens the playbar beside it, the two long steps give way — folding
	 *  their width as well as their ink, so nothing after them jumps. */
	const FOLDING_FROM = 2;
	const givingWay = $derived(table.asks.playbarHolds && !!table.asks.shown);
</script>

<section class="combat-bar">
	<span class="bar-label"><Icon name="timer" size={13} /> {$_('combat.timeSkip.title')}</span>
	{#if backStep}
		<button
			type="button"
			class="step back"
			aria-label={$_('combat.timeSkip.back', { values: { rounds: backStep[1] } })}
			onclick={combat.stepTimeBack}
			use:provenance={$_('combat.timeSkip.back', { values: { rounds: backStep[1] } })}
		>
			<Icon name="undo-2" size={12} />
			{$_(backStep[2])}
		</button>
	{/if}
	{#each STEPS as [key, rounds], i (key)}
		<button
			type="button"
			class="step"
			class:gives-way={i >= FOLDING_FROM && givingWay}
			aria-hidden={i >= FOLDING_FROM && givingWay ? true : undefined}
			tabindex={i >= FOLDING_FROM && givingWay ? -1 : undefined}
			onclick={() => combat.economy.advanceTime(rounds)}
			use:provenance={$_('combat.timeSkip.hint', { values: { rounds } })}
		>
			{$_(key)}
		</button>
	{/each}
	<!-- Dawn and dusk are BOUNDARIES, not durations: a wand recharges at dawn, and the app has no
	     clock to know when that is, so the player says so. Shown only when something comes back
	     there — a button that could never do anything says the wrong thing about the sheet. -->
	{#if combat.hasDawnPool}
		<button
			type="button"
			class="step boundary"
			onclick={() => combat.resources.passBoundary('dawn')}
			use:provenance={$_('combat.timeSkip.newDayHint')}
		>
			<Icon name="sun" size={12} />
			{$_('combat.timeSkip.newDay')}
		</button>
	{/if}
	{#if combat.hasDuskPool}
		<button
			type="button"
			class="step boundary"
			onclick={() => combat.resources.passBoundary('dusk')}
			use:provenance={$_('combat.timeSkip.nightfallHint')}
		>
			<Icon name="moon" size={12} />
			{$_('combat.timeSkip.nightfall')}
		</button>
	{/if}
</section>

<style>
	/* container + label come from the shared .combat-bar / .bar-label (components.css) */
	.step {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-xs);
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-full);
		padding: var(--space-1) var(--space-2-5);
		cursor: pointer;
		color: var(--color-text-muted);
		/* room for the longest step in any shipped locale; the fold animates from it */
		max-width: 12rem;
		overflow: hidden;
		transition:
			opacity 140ms linear,
			max-width 320ms cubic-bezier(0.2, 0.8, 0.2, 1),
			padding 320ms cubic-bezier(0.2, 0.8, 0.2, 1),
			margin 320ms cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	/* a boundary is a different KIND of press than "skip ten minutes": it fires a recharge */
	.step.boundary {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		border-color: var(--color-border-strong);
		color: var(--color-text);
	}
	.step.gives-way {
		opacity: 0;
		max-width: 0;
		padding-inline: 0;
		border-width: 0;
		margin-inline-start: calc(-1 * var(--space-2));
	}
	:global(:root[data-motion='reduced']) .step {
		transition: none;
	}
	.step:hover {
		border-color: var(--color-border-strong);
		color: var(--color-text);
	}
</style>
