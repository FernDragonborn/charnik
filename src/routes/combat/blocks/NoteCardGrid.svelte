<script lang="ts">
	// A grid of note cards out of the character's whole list — a kind's on Cards, a session's in the
	// Journal. A press opens a card in place; a new card opens the same way, and one left with no name
	// and no words goes again on Done.
	import { _ } from '#lib/i18n/index.ts';
	import { toast } from '#lib/toast/toast.ts';
	import { NOTE_CARD_KIND, type NoteCard } from '#lib/character/schema.ts';
	import { addCard, cardKinds, removeCard, setCardSession, updateCard } from '../note-cards';
	import NoteCardItem from './NoteCardItem.svelte';

	let {
		cards = $bindable(),
		shown,
		sessions,
		showSession,
	}: {
		/** Every card the character has; the grid writes back into it. */
		cards: NoteCard[];
		/** The cards this grid shows. */
		shown: NoteCard[];
		sessions: string[];
		showSession: boolean;
	} = $props();

	let openId = $state<string | null>(null);
	const kinds = $derived(cardKinds(cards));
	const OFFERED: string[] = Object.values(NOTE_CARD_KIND);
	/** A kind the app offers by its own word; a kind a file names, by that name. */
	const kindLabel = (each: string): string =>
		OFFERED.includes(each) ? $_(`combat.cards.kind.${each}`) : each;

	/** A new card of `kind`, met in `session` when one is given, open for its name. */
	export function add(kind: string, session: string | null = null): void {
		const id = crypto.randomUUID();
		const card: NoteCard = { id, kind, name: '', text: '', done: false };
		cards = addCard(cards, session === null ? card : { ...card, session });
		openId = id;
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

{#if shown.length}
	<div class="cards">
		{#each shown as card (card.id)}
			<NoteCardItem
				{card}
				open={openId === card.id}
				{kinds}
				{sessions}
				{kindLabel}
				{showSession}
				onopen={() => (openId = card.id)}
				onchange={(patch) => (cards = updateCard(cards, card.id, patch))}
				onsession={(heading) => (cards = setCardSession(cards, card.id, heading))}
				onclose={() => close(card)}
				onremove={() => remove(card)}
			/>
		{/each}
	</div>
{/if}

<style>
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
		gap: var(--space-2);
	}
</style>
