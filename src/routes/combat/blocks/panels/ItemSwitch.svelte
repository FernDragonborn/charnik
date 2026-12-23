<script lang="ts">
	// What an item can be on this character — equipped, attuned, worn by the form — said the same way for
	// each and at every width: the word never turns into the opposite action, the track shows which it is.
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import { provenance } from '#lib/actions/provenance.ts';

	let {
		on,
		item,
		state,
		hint,
		icon,
		onflip,
	}: {
		on: boolean;
		item: string;
		state: string;
		hint: string;
		// drawn in place of the track and the word, where a narrow column has room for one mark
		icon?: IconName;
		onflip: () => void;
	} = $props();
</script>

<button
	type="button"
	role="switch"
	class={icon ? 'item-mark' : 'item-switch'}
	aria-checked={on}
	aria-label={`${item}: ${state}`}
	use:provenance={hint}
	onclick={onflip}
>
	{#if icon}
		<Icon name={icon} size={16} />
	{:else}
		<span class="toggle-track" class:on aria-hidden="true"></span>
		{state}
	{/if}
</button>

<style>
	.item-switch {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		flex: none;
		/* the longest of its words in a shipped language, so the tracks of a list stand in a column */
		min-width: 7.5rem;
		min-height: var(--size-8);
		padding: 0 var(--space-1);
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-text-muted);
		font-family: var(--font-body);
		font-size: var(--font-size-xs);
		cursor: pointer;
	}
	.item-switch[aria-checked='true'] {
		color: var(--color-text);
	}
	.item-mark {
		flex: none;
		display: grid;
		place-items: center;
		width: var(--size-8);
		height: var(--size-8);
		padding: 0;
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius);
		background: transparent;
		color: var(--color-text-muted);
		cursor: pointer;
	}
	.item-mark:hover {
		color: var(--color-text);
	}
	.item-mark[aria-checked='true'] {
		border-color: var(--color-good);
		background: var(--color-good-soft);
		color: var(--color-good);
	}
	/* the words are larger under a finger */
	@media (--finger) {
		.item-switch {
			min-width: 8.5rem;
		}
	}
</style>
