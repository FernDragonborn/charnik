<script lang="ts">
	// One resource as a chip: its name spends one, its pips or stepper set the count. The Combat
	// section's Resources block and Mine draw the same chip.
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { contextAct } from '#lib/actions/contextAct.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { range, rechargeLabel } from '#lib/combat/helpers.ts';
	import { MINE_KIND } from '#lib/combat/mine.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { sayText } from '#lib/util/say.ts';
	import { combat } from '../combat-view-model.svelte';
	import { playLayout } from '../play-layout.svelte.ts';
	import MinePin from './MinePin.svelte';
	import PoolStepper from './PoolStepper.svelte';

	let {
		r,
		row = false,
	}: {
		r: CharacterSheet['resources'][number];
		/** A row the width of its list — the phone's Mine (PHONE-ROWS) — rather than a chip. */
		row?: boolean;
	} = $props();
	// Above this many pips a row is a wall of dots (and a garbage homebrew `max` could OOM the
	// render) — past the cap we show a numeric counter instead of pips (B10).
	const PIP_CAP = 20;
	const spent = $derived(combat.resources.resourceSpent(r.id));
	const menu = (event: Event) =>
		combat.menus.openRowMenu(
			{
				title: r.name,
				why: [sayText(rechargeLabel(r.recharge), $_), r.source].filter(Boolean).join('\n'),
				pin: combat.mine.pinFor(MINE_KIND.resource, r.id),
			},
			event,
		);
</script>

<!-- the chip's NAME is the "use one" action (UBUG-8): when the pool has exactly ONE
	     action-option it RUNS it (Second Wind heals, Rage enters the state — cost + turn
	     slot included, UBUG-16); with several or none it decrements the pool. The pips
	     beside it set the count manually, and they are real buttons for the same reason
	     the slot pips in the Spells panel are: a pip nested in the chip's `<button>` is
	     invalid content that the chip then swallows the tab stop of, leaving a keyboard
	     able to SPEND a use and never to restore one. -->
<span class="resource" class:as-row={row} use:contextAct={{ touch: true, open: menu }}>
	<button
		type="button"
		class="resource-use"
		use:provenance={$_('combat.resource.useOneTitle', {
			values: {
				name: r.name,
				recharge: sayText(rechargeLabel(r.recharge), $_),
				source: r.source,
			},
		})}
		onclick={() => combat.useResourceOrEnter(r.id, r.max)}
	>
		{r.name}
	</button>
	<MinePin kind={MINE_KIND.resource} id={r.id} name={r.name} />
	{#if Number.isFinite(r.max) && playLayout.fingerScreen}
		<PoolStepper
			name={r.name}
			left={r.max - spent}
			full={r.max}
			onpip={(i) => combat.resources.resourceClick(r.id, r.max, i)}
		/>
	{:else if Number.isFinite(r.max) && r.max <= PIP_CAP}
		<span class="resource-pips">
			{#each range(r.max) as i (i)}
				<button
					type="button"
					class="resource-pip"
					class:used={i >= r.max - spent}
					aria-label="{r.name} {i + 1}"
					onclick={() => combat.resources.resourceClick(r.id, r.max, i)}
				></button>
			{/each}
		</span>
		<small>{r.max - spent}/{r.max}</small>
	{:else if Number.isFinite(r.max)}
		<!-- too many to draw as pips (B10): numeric counter only -->
		<small>{r.max - spent}/{r.max}</small>
	{:else}
		<!-- an unlimited pool (`inf` max — 5e Rage at 20): count uses since recharge -->
		<small>{spent} · ∞</small>
	{/if}
</span>

<style>
	/* the chip's NAME is the "use one" button (UBUG-8) and fills it, so the chip still reads as one
	   clickable thing and highlights on hover */
	.resource {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1-5);
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-xs);
		color: var(--color-text);
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-full);
		padding: var(--space-1) var(--space-2-5);
	}
	/* a row lines up with the rows above and below it: the name takes the line, what counts stands
	   at its end */
	.resource.as-row {
		display: flex;
		width: 100%;
		box-sizing: border-box;
		border-width: var(--border-thin) 0 0;
		border-radius: 0;
		background: transparent;
		padding: var(--space-1-5) var(--space-1-5);
		font-size: var(--font-size-sm);
	}
	/* the stepper is already a finger's height: the row adds only a hairline around it */
	.resource.as-row:has(:global(.pool-stepper)) {
		padding-block: var(--space-0-5);
	}
	.as-row .resource-use {
		flex: 1;
		min-width: 0;
		text-align: start;
	}
	.resource-use {
		padding: 0;
		border: 0;
		background: transparent;
		font: inherit;
		color: inherit;
		cursor: pointer;
	}
	.resource small {
		font-family: var(--font-mono);
		color: var(--color-text-muted);
	}
	.resource:hover {
		background: var(--color-border);
	}
	.resource-pips {
		display: inline-flex;
		gap: var(--space-1);
	}
	.resource-pip {
		display: inline-block;
		position: relative;
		width: var(--size-3);
		height: var(--size-3);
		padding: 0;
		border: var(--border-thin) solid var(--color-resource);
		border-radius: 50%;
		background: var(--color-resource);
		cursor: pointer;
	}
	/* a 12px dot is below any reasonable pointer target; the inset grows the hit area without moving
	   what is drawn (ui.md ▸ Every interactive element says so) */
	.resource-pip::before {
		content: '';
		position: absolute;
		inset: -3px;
	}
	.resource-pip.used {
		background: transparent;
		border-color: var(--color-border-strong);
	}
</style>
