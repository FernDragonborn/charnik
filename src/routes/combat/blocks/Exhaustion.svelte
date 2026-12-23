<script lang="ts">
	// D19: exhaustion is a LEVELED state (not a binary condition), so it lives in its OWN block to the
	// RIGHT of the HP panel (read HP first, exhaustion second). The gauge tracks match the HP bar (a
	// neutral track + solid fill, no coloured outline): discrete pips when the ladder is small
	// (max_level ≤ 6), a smooth rectangular scale when it's larger (a homebrew 20-rung ladder). Both
	// clamp to the row's max_level and carry a −/+ stepper; pips are also click-to-set. Hidden when no
	// exhaustion content is loaded (exhaustionMax === 0). Reads the shared `combat` view-model.
	import Icon from '#lib/components/Icon.svelte';
	import type { Character } from '#lib/character/schema.ts';
	import { combat } from '../combat-view-model.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { rowGrid } from '#lib/actions/rowGrid.ts';

	let { c }: { c: Character } = $props();
	const max = $derived(combat.effects.exhaustionMax);
	const level = $derived(c.play.exhaustion);
	const pips = $derived(max <= 6 ? Array.from({ length: max }, (_, i) => i) : []);
</script>

{#if max > 0}
	<div class="exhaustion">
		{#if max <= 6}
			<!-- the pips are one Tab stop walked by ←/→ (the keyboard standard); the steppers beside are the rest -->
			<div class="gauge-grid" use:rowGrid={'.pips'}>
				<div class="gauge pips" role="group" aria-label={$_('combat.exhaustion.gauge')}>
					{#each pips as i (i)}
						<button
							type="button"
							class="pip"
							class:on={level > i}
							aria-label={$_('combat.exhaustion.pip', { values: { level: i + 1 } })}
							aria-pressed={level > i}
							onclick={() => combat.effects.setExhaustion(level === i + 1 ? i : i + 1)}
						></button>
					{/each}
				</div>
			</div>
		{:else}
			<div
				class="gauge smooth"
				role="img"
				aria-label={$_('combat.exhaustion.reading', { values: { level, max } })}
			>
				<i class="fill" style="height:{(level / max) * 100}%"></i>
			</div>
		{/if}
		<div class="side">
			<div class="exhaustion-title">{$_('combat.exhaustion.title')}</div>
			<div class="exhaustion-num" class:on={level > 0}>{level}<small>/{max}</small></div>
			<div class="exhaustion-step">
				<button
					type="button"
					aria-label={$_('combat.exhaustion.decrease')}
					onclick={() => combat.effects.setExhaustion(level - 1)}
				>
					<Icon name="minus" size={12} />
				</button>
				<button
					type="button"
					aria-label={$_('combat.exhaustion.increase')}
					onclick={() => combat.effects.setExhaustion(level + 1)}
				>
					<Icon name="plus" size={12} />
				</button>
			</div>
		</div>
	</div>
{/if}

<style>
	/* narrow, so the hit points beside it get the width: the title over the pips, the number and its
	   two steppers beside them */
	.exhaustion {
		flex: none;
		width: max-content; /* a longer word for the title widens the card */
		min-width: 92px;
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-lg);
		padding: var(--space-2);
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		grid-template-areas:
			'title title'
			'gauge num'
			'gauge step';
		align-items: center;
		justify-items: center;
		gap: var(--space-1-5) var(--space-2);
	}
	/* gauge column — tracks match the HP bar: neutral track, solid fill, NO coloured outline */
	.gauge-grid {
		display: contents;
	}
	.gauge {
		grid-area: gauge;
		align-self: stretch;
		flex: none;
		width: var(--size-5-5);
		min-height: 78px;
		display: flex;
		flex-direction: column-reverse;
	}
	.gauge.pips {
		gap: var(--space-1);
	}
	.pip {
		flex: 1;
		min-height: 8px;
		padding: 0;
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
		cursor: pointer;
	}
	.pip.on {
		background: var(--color-danger);
	}
	.pip:hover {
		filter: brightness(1.15);
	}
	.gauge.smooth {
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
		overflow: hidden;
	}
	.gauge.smooth .fill {
		display: block;
		width: 100%;
		background: var(--color-danger);
		border-radius: var(--radius-sm) var(--radius-sm) 0 0;
	}
	.side {
		display: contents;
	}
	.exhaustion-title {
		grid-area: title;
		justify-self: stretch;
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		letter-spacing: var(--tracking-label);
		text-transform: uppercase;
		color: var(--color-text-muted);
		text-align: center;
	}
	.exhaustion-num {
		grid-area: num;
		font-family: var(--font-mono);
		font-size: var(--font-size-xl);
		font-weight: 700;
		line-height: 1;
		color: var(--color-text-muted);
	}
	.exhaustion-num.on {
		color: var(--color-danger);
	}
	.exhaustion-num small {
		font-size: var(--font-size-body);
		font-weight: 500;
		color: var(--color-text-muted);
	}
	.exhaustion-step {
		grid-area: step;
		display: flex;
		gap: var(--space-1-5);
		width: 100%;
	}
	.exhaustion-step button {
		flex: 1;
		padding: var(--space-0-5) 0;
		font-size: var(--font-size-md);
		font-weight: 600;
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
		color: var(--color-text);
		cursor: pointer;
	}
	.exhaustion-step button:hover {
		filter: brightness(1.15);
	}
</style>
