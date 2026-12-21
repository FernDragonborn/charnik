<script lang="ts">
	// One note card, as Cards and the Journal both show it: closed, its name and words, a press away
	// from open; open, its name, kind, session and words in place, with Remove and Done.
	import { submitOnEnter } from '#lib/actions/submitOnEnter.ts';
	import { growToFit } from '#lib/actions/growToFit.ts';
	import { takeFocus } from '#lib/actions/takeFocus.ts';
	import { _ } from '#lib/i18n/index.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { NOTE_CARD_KIND, type NoteCard } from '#lib/character/schema.ts';

	let {
		card,
		open,
		kinds,
		sessions,
		kindLabel,
		showSession,
		onopen,
		onchange,
		onsession,
		onclose,
		onremove,
	}: {
		card: NoteCard;
		open: boolean;
		/** The kinds a card may take, in the order they are offered. */
		kinds: string[];
		/** The journal's session headings, which a card may be met in. */
		sessions: string[];
		kindLabel: (kind: string) => string;
		/** Name the card's session on the closed card — where the cards are not already under it. */
		showSession: boolean;
		onopen: () => void;
		onchange: (patch: Partial<NoteCard>) => void;
		onsession: (heading: string | null) => void;
		onclose: () => void;
		onremove: () => void;
	} = $props();

	// a session the journal no longer heads stays choosable while the card still names it
	const sessionChoices = $derived(
		card.session === undefined || sessions.includes(card.session)
			? sessions
			: [...sessions, card.session],
	);
	const NO_SESSION = '';
</script>

{#if open}
	<div class="card open">
		<input
			class="text-field"
			type="text"
			aria-label={$_('combat.cards.name')}
			placeholder={$_('combat.cards.name')}
			value={card.name}
			oninput={(e) => onchange({ name: e.currentTarget.value })}
			use:takeFocus
			use:submitOnEnter={onclose}
		/>
		<div class="card-fields">
			<select
				class="text-field"
				aria-label={$_('combat.cards.kinds')}
				value={card.kind}
				onchange={(e) => onchange({ kind: e.currentTarget.value })}
			>
				{#each kinds as each (each)}
					<option value={each}>{kindLabel(each)}</option>
				{/each}
			</select>
			<select
				class="text-field"
				aria-label={$_('combat.cards.session')}
				value={card.session ?? NO_SESSION}
				onchange={(e) => onsession(e.currentTarget.value || null)}
			>
				<option value={NO_SESSION}>{$_('combat.cards.noSession')}</option>
				{#each sessionChoices as heading (heading)}
					<option value={heading}>{heading}</option>
				{/each}
			</select>
		</div>
		<textarea
			class="text-field"
			aria-label={$_('combat.cards.text')}
			placeholder={$_('combat.cards.text')}
			rows="2"
			value={card.text}
			oninput={(e) => onchange({ text: e.currentTarget.value })}
			use:growToFit></textarea>
		<div class="card-acts">
			<button class="pill-btn" onclick={onremove}>
				<Icon name="trash-2" size={12} />
				{$_('combat.cards.remove')}
			</button>
			<button class="pill-btn" onclick={onclose}>{$_('combat.bio.done')}</button>
		</div>
	</div>
{:else}
	<div class="card" class:done={card.done}>
		{#if card.kind === NOTE_CARD_KIND.todo}
			<input
				type="checkbox"
				checked={card.done}
				aria-label={$_('combat.cards.done', { values: { name: card.name } })}
				onchange={(e) => onchange({ done: e.currentTarget.checked })}
			/>
		{/if}
		<button class="card-body" onclick={onopen}>
			<b>{card.name || $_('combat.cards.unnamed')}</b>
			{#if card.text}<span>{card.text}</span>{/if}
			{#if showSession && card.session !== undefined}<small>{card.session}</small>{/if}
		</button>
	</div>
{/if}

<style>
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
	.card-fields {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.card-fields select {
		flex: 1 1 8rem;
		min-width: 0;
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
	.card-body span,
	.card-body small {
		color: var(--color-text-muted);
		font-size: var(--font-size-xs);
		line-height: 1.45;
	}
	.card-body small {
		font-family: var(--font-mono);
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
</style>
