<script lang="ts">
	// The star a pinned row carries in its own panel: it says the row is in Mine, and one press takes
	// it out — of Mine too, because a pin is one fact (`#lib/combat/mine.ts`). A row not pinned shows an
	// outline to press only where the panel offers it; everywhere else the way in is the row's menu.
	import { provenance } from '#lib/actions/provenance.ts';
	import type { MineKind } from '#lib/combat/mine.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { combat } from '../combat-view-model.svelte';

	let {
		kind,
		id,
		name,
		offered = false,
	}: { kind: MineKind; id: string; name: string; offered?: boolean } = $props();
	const pinned = $derived(combat.mine.isPinned(kind, id));
	const label = $derived(
		$_(pinned ? 'combat.mine.unpinRow' : 'combat.mine.pinRow', { values: { name } }),
	);
</script>

{#if pinned || offered}
	<button
		type="button"
		class="mine-pin"
		class:on={pinned}
		aria-pressed={pinned}
		aria-label={label}
		use:provenance={label}
		onclick={(event) => {
			event.stopPropagation();
			// inside a <summary> the press would also open the row
			event.preventDefault();
			combat.mine.togglePin(kind, id);
		}}
	>
		<Icon name="star" size={12} fill={pinned ? 'currentColor' : 'none'} />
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
		color: var(--color-border-strong);
		cursor: pointer;
	}
	.mine-pin.on {
		color: var(--color-resource);
	}
</style>
