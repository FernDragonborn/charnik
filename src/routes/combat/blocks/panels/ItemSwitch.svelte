<script lang="ts">
	// What an item can be on this character — equipped, attuned, worn by the form — said the same way for
	// each and at every width: the word never turns into the opposite action, the track shows which it is.
	import { provenance } from '#lib/actions/provenance.ts';

	let {
		on,
		item,
		state,
		hint,
		onflip,
	}: { on: boolean; item: string; state: string; hint: string; onflip: () => void } = $props();
</script>

<button
	type="button"
	role="switch"
	class="item-switch"
	aria-checked={on}
	aria-label={`${item}: ${state}`}
	use:provenance={hint}
	onclick={onflip}
>
	<span class="toggle-track" class:on aria-hidden="true"></span>
	{state}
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
	/* the words are larger under a finger */
	@media (--finger) {
		.item-switch {
			min-width: 8.5rem;
		}
	}
</style>
