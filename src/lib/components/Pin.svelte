<script lang="ts">
	// Pin toggle: a filled star is in Mine, an outline one is not.
	import { provenance } from '#lib/actions/provenance.ts';
	import Icon from './Icon.svelte';

	let {
		on = false,
		title,
		onclick,
	}: { on?: boolean; title?: string; onclick?: () => void } = $props();
</script>

<button
	class="icon-toggle pin"
	class:on
	type="button"
	use:provenance={title}
	aria-label={title}
	aria-pressed={on}
	{onclick}
>
	<Icon name="star" size={13} fill={on ? 'currentColor' : 'none'} />
</button>

<style>
	/* base .icon-toggle is global (components.css); the pinned state uses the star's gold, local
	   to Pin */
	.icon-toggle {
		font-size: var(--font-size-sm);
	}
	.icon-toggle.on {
		color: var(--color-resource);
		border-color: var(--color-resource-line);
		background: var(--color-resource-soft);
	}
</style>
