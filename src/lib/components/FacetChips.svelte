<script lang="ts">
	// What the list is narrowed by, over the list itself: each one a press from gone.
	import Icon from './Icon.svelte';
	import { togglePick, valueLabel, type FacetPicks } from '#lib/content/grouping.ts';
	import type { ContentGraph } from '#lib/content/loader.ts';
	import type { ContentType } from '#lib/content/schemas.ts';
	import { _ } from '#lib/i18n/index.ts';

	let {
		type,
		graph,
		picks = $bindable(),
	}: { type: ContentType; graph: ContentGraph | null; picks: FacetPicks } = $props();

	const picked = $derived(
		Object.entries(picks).flatMap(([key, values]) =>
			values.map((value) => ({
				key,
				value,
				label: valueLabel(value, key, { type, t: $_, graph }),
			})),
		),
	);
</script>

{#each picked as pick (`${pick.key}:${pick.value}`)}
	<button
		type="button"
		class="chip picked-facet"
		aria-label={$_('app.remove', { values: { name: pick.label } })}
		onclick={() => (picks = togglePick(picks, pick.key, pick.value))}
	>
		{pick.label}
		<Icon name="x" size={11} />
	</button>
{/each}

<style>
	.picked-facet {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		flex: none;
		color: var(--color-text);
		border-color: var(--color-border-strong);
	}
	@media (--finger) {
		.picked-facet {
			min-height: var(--size-8);
		}
	}
</style>
