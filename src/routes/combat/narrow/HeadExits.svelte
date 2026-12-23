<script lang="ts">
	// The ways out of the phone's play screen, under the character's name: the app's top bar is tucked
	// away there, so its views and the search stand where a press on the name already leads.
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { ui } from '#lib/stores/ui.svelte.ts';
	import { resolve } from '$app/paths';
	import { primaryNav } from '../../primary-nav.ts';

	let { onleave }: { onleave: () => void } = $props();

	const exits = $derived(primaryNav().filter(({ href }) => href !== resolve('combat')));

	function search(): void {
		onleave();
		ui.commandPaletteOpen = true;
	}
</script>

<nav class="exits" aria-label={$_('nav.primary')}>
	<button type="button" class="exit" onclick={search}>
		<Icon name="search" size={18} />{$_('nav.search')}
	</button>
	{#each exits as { href, key, icon } (href)}
		<a class="exit" {href}><Icon name={icon} size={18} />{$_(key)}</a>
	{/each}
</nav>

<style>
	.exits {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
		gap: var(--space-1);
		padding-block-end: var(--space-2);
		margin-block-end: var(--space-3);
		border-block-end: var(--border-thin) solid var(--color-border);
	}
	.exit {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-block-size: var(--size-touch);
		padding-inline: var(--space-2);
		border: 0;
		border-radius: var(--radius);
		background: transparent;
		color: var(--color-text);
		font: inherit;
		font-size: var(--font-size-body);
		text-align: start;
		text-decoration: none;
		cursor: pointer;
	}
	.exit:hover {
		background: var(--color-surface-2);
	}
</style>
