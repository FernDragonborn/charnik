<script lang="ts">
	// The note cards by kind (`note-cards.ts`): people, places and things to do, found by search or by
	// kind. A press on a card opens it in place; a new card opens the same way, and one left with no
	// name and no words goes again on Done.
	import { submitOnEnter } from '#lib/actions/submitOnEnter.ts';
	import { growToFit } from '#lib/actions/growToFit.ts';
	import { takeFocus } from '#lib/actions/takeFocus.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { toast } from '#lib/toast/toast.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { NOTE_CARD_KIND, type NoteCard } from '#lib/character/schema.ts';
	import {
		addCard,
		cardKinds,
		countOfKind,
		groupCards,
		removeCard,
		updateCard,
	} from '../note-cards';

	let { cards = $bindable() }: { cards: NoteCard[] } = $props();

	let query = $state('');
	let kind = $state<string | null>(null);
	let openId = $state<string | null>(null);
	const groups = $derived(groupCards(cards, kind, query));
	const kinds = $derived(cardKinds(cards));
	const OFFERED: string[] = Object.values(NOTE_CARD_KIND);
	/** A kind the app offers by its own word; a kind a file names, by that name. */
	const kindLabel = (each: string): string =>
		OFFERED.includes(each) ? $_(`combat.cards.kind.${each}`) : each;

	function addOfKind(each: string): void {
		const id = crypto.randomUUID();
		cards = addCard(cards, { id, kind: each, name: '', text: '', done: false });
		openId = id;
	}

	function change(id: string, patch: Partial<NoteCard>): void {
		cards = updateCard(cards, id, patch);
	}

	function close(card: NoteCard): void {
		openId = null;
		if (!card.name.trim() && !card.text.trim()) cards = removeCard(cards, card.id);
	}

	function remove(card: NoteCard): void {
		const before = cards;
		cards = removeCard(cards, card.id);
		openId = null;
		toast($_('combat.cards.removed', { values: { name: card.name || kindLabel(card.kind) } }), {
			action: { label: $_('combat.undo'), onClick: () => (cards = before) },
		});
	}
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
				<button class="pill-btn" onclick={() => addOfKind(group.kind)}>
					<Icon name="plus" size={12} />
					{$_('app.add')}
				</button>
			</div>
			{#if group.cards.length}
				<div class="cards">
					{#each group.cards as card (card.id)}
						{#if openId === card.id}
							<div class="card open">
								<input
									class="text-field"
									type="text"
									aria-label={$_('combat.cards.name')}
									placeholder={$_('combat.cards.name')}
									value={card.name}
									oninput={(e) => change(card.id, { name: e.currentTarget.value })}
									use:takeFocus
									use:submitOnEnter={() => close(card)}
								/>
								<textarea
									class="text-field"
									aria-label={$_('combat.cards.text')}
									placeholder={$_('combat.cards.text')}
									rows="2"
									value={card.text}
									oninput={(e) => change(card.id, { text: e.currentTarget.value })}
									use:growToFit></textarea>
								<div class="card-acts">
									<button class="pill-btn" onclick={() => remove(card)}>
										<Icon name="trash-2" size={12} />
										{$_('combat.cards.remove')}
									</button>
									<button class="pill-btn" onclick={() => close(card)}>
										{$_('combat.bio.done')}
									</button>
								</div>
							</div>
						{:else}
							<div class="card" class:done={card.done}>
								{#if card.kind === NOTE_CARD_KIND.todo}
									<input
										type="checkbox"
										checked={card.done}
										aria-label={$_('combat.cards.done', { values: { name: card.name } })}
										onchange={(e) => change(card.id, { done: e.currentTarget.checked })}
									/>
								{/if}
								<button class="card-body" onclick={() => (openId = card.id)}>
									<b>{card.name || $_('combat.cards.unnamed')}</b>
									{#if card.text}<span>{card.text}</span>{/if}
								</button>
							</div>
						{/if}
					{/each}
				</div>
			{:else}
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
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
		gap: var(--space-2);
	}
	.card {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		background: var(--color-surface-2);
		border-radius: var(--radius);
		padding: var(--space-2) var(--space-2-5);
	}
	.card.open {
		flex-direction: column;
		align-items: stretch;
		grid-column: 1 / -1;
	}
	.card-body {
		all: unset;
		box-sizing: border-box;
		cursor: pointer;
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-0-5);
		overflow-wrap: anywhere;
	}
	.card-body:focus-visible {
		outline: var(--focus-ring);
	}
	.card-body b {
		font-family: var(--font-display);
	}
	.card-body span {
		color: var(--color-text-muted);
		font-size: var(--font-size-xs);
		line-height: 1.45;
	}
	.done .card-body b {
		text-decoration: line-through;
		color: var(--color-text-muted);
	}
	.card-acts {
		display: flex;
		justify-content: space-between;
	}
	.card.open textarea {
		resize: vertical;
	}
	.empty {
		margin: 0;
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}
</style>
