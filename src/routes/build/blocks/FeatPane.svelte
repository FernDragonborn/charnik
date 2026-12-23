<script lang="ts">
	// A feat/ASI slot. Deliberately NOT the plain pick layout: this level asks a question with two
	// different kinds of answer, so the ability-improvement option gets its own card with its own
	// allocator on top of the feat list, and a chosen feat's sub-choices (a half-feat's +1, a
	// skill-granting feat's picks) open right under it.
	import { isStrictIn } from '#lib/character/rule-enforcement.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { abilityShortLabel } from '#lib/util/format.ts';
	import { build, ASI } from '../build-view-model.svelte';
	import type { Inspector } from '../inspector.svelte';
	import { ABILITIES } from '#lib/character/schema.ts';
	import InspectorGrid from './InspectorGrid.svelte';
	import FeatSubChoices from './FeatSubChoices.svelte';
	const b = build;

	// `ins` is a prop for the same reason InspectorGrid takes one — see there.
	let { slotKey, ins }: { slotKey: string; ins: Inspector } = $props();

	const chosen = $derived(b.draft.slotFeats[slotKey] ?? '');
	const asi = $derived(b.draft.slotAsi[slotKey]);
	// A species' or a feature's slot offers no ability improvement: the improvement is what a LEVEL
	// offers, and putting it here would spend a grant on something it never granted.
	const offersAsi = $derived(b.feats.slotOffersAsi(slotKey));
</script>

<!-- Reading and taking are separate controls here too (ui.md, §11): the card body highlights the
     option so the diff below says what +2 would do, and the ✓ on its left commits it — the same pair
     the sectioned picker's rows carry. A single click that commits would make this the one thing in
     the pane that decides for you. -->
{#if offersAsi}
	<div class="asi-card" class:is-active={ins.previewId === ASI} class:is-taken={chosen === ASI}>
		<button
			class="addbtn"
			class:on={chosen === ASI}
			aria-pressed={chosen === ASI}
			aria-label={$_('build.picker.takeRow', { values: { name: $_('build.feats.asi') } })}
			onclick={() => ins.take(ASI)}
		>
			<Icon name="check" size={12} />
		</button>
		<button
			class="asi-body"
			onclick={(event) => event.detail < 2 && (ins.previewId = ASI)}
			ondblclick={() => ins.take(ASI)}
		>
			<b>{$_('build.feats.asi')}</b>
			<span>{$_('build.feats.asiHint')}</span>
		</button>
	</div>
{/if}

{#if chosen === ASI && asi}
	<div class="alloc">
		<div class="segment-group small" role="group" aria-label={$_('build.feats.asiShape')}>
			<button
				class:on={asi.shape === '2'}
				aria-pressed={asi.shape === '2'}
				onclick={() => b.feats.setAsiShape(slotKey, '2')}
			>
				{$_('build.feats.asiTwo')}
			</button>
			<button
				class:on={asi.shape === '1-1'}
				aria-pressed={asi.shape === '1-1'}
				onclick={() => b.feats.setAsiShape(slotKey, '1-1')}
			>
				{$_('build.feats.asiOneOne')}
			</button>
		</div>
		<div class="chips">
			{#each ABILITIES as ab (ab)}
				{@const amount = b.feats.asiBoostFor(slotKey)[ab]}
				{@const on = asi.picks.includes(ab)}
				<!-- RAW: an ASI cannot raise a score above 20. Strict blocks, Free lets it through. -->
				{@const blocked =
					isStrictIn(b.draft, 'feats') &&
					!on &&
					b.feats.passesAbilityCap(slotKey, ab, asi.shape === '2' ? 2 : 1)}
				<button
					class="pick-chip"
					class:on
					class:dim={blocked}
					disabled={blocked}
					onclick={() => b.feats.toggleAsiPick(slotKey, ab)}
				>
					{abilityShortLabel(ab, $_)}{#if amount}<span class="gold">&nbsp;+{amount}</span>{/if}
				</button>
			{/each}
		</div>
	</div>
{/if}

<!-- everything the slot owes once something is in it goes in the SAME scroll region as the feats: a
     Skilled-shaped feat adds eighteen skill chips under there, and one region that grows is what
     keeps a short pane from clipping the grid AND the chips at once. -->
<InspectorGrid {ins} placeholder={$_('build.feats.searchFeats')}>
	{#snippet extra()}
		<!-- a taken feat's own sub-choices belong to the slot, so they live with it rather than in a
		     separate pane — and they are the same block the granted origin feat renders. -->
		<FeatSubChoices choiceKey={slotKey} />
	{/snippet}
</InspectorGrid>

<style>
	/* the row shape the sectioned picker uses: state on the left, the thing itself beside it */
	.asi-card {
		box-sizing: border-box;
		flex: none;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2-5) var(--space-3);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
	}
	.asi-card:hover {
		border-color: var(--color-accent);
	}
	.asi-body {
		all: unset;
		flex: 1;
		min-width: 0;
		cursor: pointer;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.asi-body:focus-visible {
		outline: var(--focus-ring);
		outline-offset: 3px;
	}
	.asi-card b {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-sm);
	}
	.asi-card span {
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
		line-height: 1.45;
	}
</style>
