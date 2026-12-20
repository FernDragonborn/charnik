<script lang="ts">
	// The star a pinned row carries in its own panel: it says the row is in Mine, and one press takes
	// it out — of Mine too, because a pin is one fact (`#lib/combat/mine.ts`). Drawn only while the
	// row is pinned: the way in is the row's menu, the way out stands where the pin shows.
	import { provenance } from '#lib/actions/provenance.ts';
	import type { MineKind } from '#lib/combat/mine.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { combat } from '../combat-view-model.svelte';

	let { kind, id, name }: { kind: MineKind; id: string; name: string } = $props();
	const label = $derived($_('combat.mine.unpinRow', { values: { name } }));
</script>

{#if combat.mine.isPinned(kind, id)}
	<button
		type="button"
		class="mine-pin"
		aria-label={label}
		use:provenance={label}
		onclick={(event) => {
			event.stopPropagation();
			combat.mine.togglePin(kind, id);
		}}
	>
		<Icon name="star" size={12} fill="currentColor" />
	</button>
{/if}

<style>
	.mine-pin {
		position: relative;
		z-index: 1;
		flex: none;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--color-resource);
		cursor: pointer;
	}
</style>
