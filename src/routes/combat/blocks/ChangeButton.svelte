<script lang="ts">
	// "Choose what this block shows", said the same way wherever a block asks it: the prepared spells,
	// the actions, the features, the passive skills.
	import Icon from '#lib/components/Icon.svelte';
	import { provenance } from '#lib/actions/provenance.ts';
	import { _ } from '#lib/i18n/index.ts';

	let {
		what,
		choosing,
		onclick,
	}: {
		/** What is being chosen, for the name: the button's own word is one for all of them. */
		what: string;
		/** Set where the block itself turns into the choice, and the button is also the way back. */
		choosing?: boolean;
		onclick: (event: MouseEvent) => void;
	} = $props();
	const label = $derived(
		$_(choosing ? 'combat.panel.changeDone' : 'combat.panel.changeWhat', { values: { what } }),
	);
</script>

<button
	type="button"
	class="pill-btn"
	class:accent={choosing}
	aria-pressed={choosing}
	aria-label={label}
	use:provenance={label}
	{onclick}
>
	<Icon name={choosing ? 'check' : 'pencil'} size={13} />
	{$_(choosing ? 'combat.panel.done' : 'combat.panel.change')}
</button>
