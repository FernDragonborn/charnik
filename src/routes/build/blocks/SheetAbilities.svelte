<script lang="ts">
	// The six scores as the sheet shows them: score, modifier, and whether a save is proficient.
	// Clicking any of them opens the one allocator — they are never edited six different ways.
	// A score raised above what you rolled/bought reads in crimson, so a boost is visible at a glance.
	import { _ } from '#lib/i18n/index.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { abilityShortLabel } from '#lib/util/format.ts';
	import { build } from '../build-view-model.svelte';
	import { ABILITIES } from '#lib/character/schema.ts';
	import { signed } from '#lib/util/format.ts';
	import { why } from '#lib/combat/provenance-text.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { abilityProvenanceText } from '../ability-allocation.svelte';
	const b = build;

	const open = () => b.inspector.toggle({ id: 'abilities' });
	const active = $derived(b.inspector.isOpen({ id: 'abilities' }));
</script>

<div class="abilities" data-inspected={active || undefined}>
	{#each ABILITIES as ab (ab)}
		{@const block = b.sheet?.abilities[ab]}
		{@const score = block?.score.value ?? b.draft.abilities[ab]}
		{@const boosted = score > b.draft.abilities[ab]}
		<button
			class="slot tile ability"
			class:active
			class:boosted
			aria-expanded={active}
			aria-label={$_('build.abilities.scoreLabel', {
				values: { ability: abilityShortLabel(ab, $_) },
			})}
			use:provenance={block
				? why(block.score, $_)
				: abilityProvenanceText(b.abilities.provenance(ab, score), $_)}
			onclick={open}
		>
			<small>{abilityShortLabel(ab, $_)}</small>
			<span class="score">
				<b>{score}</b>
				<span class="edit-mark"><Icon name="pencil" size={12} /></span>
				<!-- What the score gained from OUTSIDE what you rolled or bought, said as a number. The
				     crimson tint alone marked that something happened without saying what, and the first
				     playtest never noticed a species' +1 at all — the popover held the only answer, and a
				     popover is a thing you open once you already suspect there is something to open. -->
				{#if boosted}<span class="bump">{signed(score - b.draft.abilities[ab])}</span>{/if}
			</span>
			<span class="mod">{block ? signed(block.mod) : ''}</span>
			{#if block?.saveProficient}<span class="save" title={$_('build.vitals.saveProficient')}>
					{$_('build.vitals.save', { values: { mod: signed(block.save.value) } })}<span
						class="visually-hidden"
					>
						, {$_('build.vitals.saveProficient')}
					</span>
				</span>{/if}
		</button>
	{/each}
</div>

<style>
	.abilities {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		gap: var(--space-2);
	}
	.ability {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1px;
		background: var(--color-surface);
		border-color: var(--color-border);
		padding: var(--space-2-5) var(--space-1-5);
	}
	/* a raised score is good news: the positive colour, never the accent red a penalty reads as */
	.ability.boosted b {
		color: var(--color-good);
	}
	.edit-mark {
		display: inline-flex;
		color: var(--color-text-muted);
	}
	.ability:hover .edit-mark,
	.ability:focus-visible .edit-mark {
		color: var(--color-accent-bright);
	}
	/* the number and its bump ride one baseline, so the tile still reads as one score */
	.score {
		display: inline-flex;
		align-items: baseline;
		gap: var(--space-1);
	}
	.bump {
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		font-weight: 600;
		color: var(--color-good);
	}
	.mod {
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.save {
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		color: var(--color-resource);
	}

	@media (max-width: 620px) {
		.abilities {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
</style>
