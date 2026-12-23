<script lang="ts" generics="Id extends string">
	// One of several, joined: the shape itself says that taking one lets go of the other. Several at
	// once are checkboxes, and an action is a button of its own.
	import Icon, { type IconName } from './Icon.svelte';

	let {
		label,
		choices,
		value,
		onpick,
	}: {
		label: string;
		choices: readonly { id: Id; label: string; icon?: IconName }[];
		value: Id;
		onpick: (id: Id) => void;
	} = $props();
</script>

<div class="segment-group segmented-choice" role="group" aria-label={label}>
	{#each choices as choice (choice.id)}
		<button
			type="button"
			class:on={value === choice.id}
			aria-pressed={value === choice.id}
			onclick={() => onpick(choice.id)}
		>
			{#if choice.icon}<Icon name={choice.icon} size={13} />{/if}
			{choice.label}
		</button>
	{/each}
</div>

<style>
	.segmented-choice {
		flex-wrap: wrap;
		width: fit-content;
		max-width: 100%;
	}
	.segmented-choice button {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1-5);
	}
	@media (--finger) {
		.segmented-choice button {
			min-height: var(--size-8);
			box-sizing: border-box;
		}
	}
</style>
