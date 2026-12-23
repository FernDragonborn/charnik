<script lang="ts">
	// The books a list draws from, each with the switch Settings has for it (`sources.svelte.ts`), so a
	// book in the way is put aside where it is in the way.
	import Switch from './Switch.svelte';
	import { sourceLabel } from '#lib/content/detail.ts';
	import { sourceConfig, toggleSource } from '#lib/content/sources.svelte.ts';
	import { _ } from '#lib/i18n/index.ts';

	let { books }: { books: readonly string[] } = $props();
</script>

<div class="dropdown-section eyebrow">{$_('compendium.books')}</div>
<ul class="books">
	{#each books as book (book)}
		<li>
			<span>{sourceLabel(book)}</span>
			<Switch
				on={!sourceConfig.disabledSources.includes(book)}
				title={$_('compendium.toggleBook', { values: { book: sourceLabel(book) } })}
				onclick={() => toggleSource(book)}
			/>
		</li>
	{/each}
</ul>
<p class="books-note">{$_('compendium.booksNote')}</p>

<style>
	.dropdown-section {
		font-size: var(--font-size-micro);
		margin: var(--space-1-5) var(--space-1) 0;
	}
	.books {
		list-style: none;
		margin: 0;
		padding: var(--space-1);
	}
	.books li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-block-size: var(--size-8);
		font-size: var(--font-size-sm);
	}
	.books-note {
		color: var(--color-text-muted);
		font-size: var(--font-size-xs);
		margin: 0 var(--space-1) var(--space-2);
	}
</style>
