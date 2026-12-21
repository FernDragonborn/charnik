<script lang="ts">
	// The note cards by kind (`note-cards.ts`): people, places and things to do, found by search or by
	// kind. A card met in a session names it; the Journal shows it under that session.
	import { _ } from '#lib/i18n/index.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { NOTE_CARD_KIND, type NoteCard } from '#lib/character/schema.ts';
	import { cardKinds, countOfKind, groupCards } from '../note-cards';
	import NoteCardGrid from './NoteCardGrid.svelte';

	let { cards = $bindable(), sessions }: { cards: NoteCard[]; sessions: string[] } = $props();

	let query = $state('');
	let kind = $state<string | null>(null);
	const groups = $derived(groupCards(cards, kind, query));
	const kinds = $derived(cardKinds(cards));
	const OFFERED: string[] = Object.values(NOTE_CARD_KIND);
	/** A kind the app offers by its own word; a kind a file names, by that name. */
	const kindLabel = (each: string): string =>
		OFFERED.includes(each) ? $_(`combat.cards.kind.${each}`) : each;
	const grids: Record<string, NoteCardGrid | undefined> = $state({});
</script>

<section class="note-cards" aria-label={$_('combat.cards.title')}>
	<div class="filters">
		<label class="search">
			<Icon name="search" size={13} />
			<input
				type="search"
				aria-label={$_('combat.cards.search')}
				placeholder={$_('combat.cards.search')}
				bind:value={query}
			/>
		</label>
		<div class="kinds" role="group" aria-label={$_('combat.cards.kinds')}>
			<button
				class="pill-btn"
				class:accent={kind === null}
				aria-pressed={kind === null}
				onclick={() => (kind = null)}
			>
				{$_('combat.cards.all')}
			</button>
			{#each kinds as each (each)}
				<button
					class="pill-btn"
					class:accent={kind === each}
					aria-pressed={kind === each}
					onclick={() => (kind = kind === each ? null : each)}
				>
					{kindLabel(each)} <span class="count">{countOfKind(cards, each)}</span>
				</button>
			{/each}
		</div>
	</div>
	{#each groups as group (group.kind)}
		<div class="kind">
			<div class="kind-head">
				<span class="eyebrow">{kindLabel(group.kind)}</span>
				<button class="pill-btn" onclick={() => grids[group.kind]?.add(group.kind)}>
					<Icon name="plus" size={12} />
					{$_('app.add')}
				</button>
			</div>
			<NoteCardGrid
				bind:this={grids[group.kind]}
				bind:cards
				shown={group.cards}
				{sessions}
				showSession
			/>
			{#if !group.cards.length}
				<p class="empty">{$_(`combat.cards.empty`)}</p>
			{/if}
		</div>
	{:else}
		<p class="empty">{$_('combat.journal.nothingFound')}</p>
	{/each}
</section>

<style>
	.note-cards {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.filters,
	.kinds {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1-5);
		align-items: center;
	}
	.search {
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		flex: 1 1 9rem;
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
		padding: var(--space-1-5) var(--space-2);
		color: var(--color-text-muted);
	}
	.search:focus-within {
		border-color: var(--color-accent);
	}
	.search input {
		all: unset;
		flex: 1;
		min-width: 0;
		color: var(--color-text);
	}
	.count {
		font-family: var(--font-mono);
		color: var(--color-text-muted);
	}
	.kind-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: var(--space-1-5);
	}
	.empty {
		margin: 0;
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}
</style>
