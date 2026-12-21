<script lang="ts">
	// The play notes as a journal by session (`journal.ts`): a note typed at the top joins the
	// session written last, the newest session stands first, and a press on a line edits that line
	// alone. The whole text stays one Edit away, so a heading is changed the way it was written. The
	// cards met in a session stand under its notes (`note-cards.ts`), and follow its heading renamed.
	import { growToFit } from '#lib/actions/growToFit.ts';
	import { submitOnEnter } from '#lib/actions/submitOnEnter.ts';
	import { takeFocus } from '#lib/actions/takeFocus.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { toast } from '#lib/toast/toast.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { NOTE_CARD_KIND, type NoteCard } from '#lib/character/schema.ts';
	import { cardsOfSession, followRenamedSessions, orphanSessions } from '../note-cards';
	import NoteCardGrid from './NoteCardGrid.svelte';
	import {
		addJournalLine,
		journalHeadings,
		journalSessionCount,
		journalSessions,
		removeJournalLine,
		replaceJournalLine,
		searchJournal,
		startJournalSession,
	} from '../journal';

	let { value = $bindable(), cards = $bindable() }: { value: string; cards: NoteCard[] } = $props();

	const sessions = $derived(journalSessions(value));
	let query = $state('');
	let searching = $state(false);
	const shown = $derived(searchJournal(sessions, query).toReversed());
	let adding = $state('');
	let editingAt = $state<number | null>(null);
	let draft = $state('');
	let editingAll = $state(false);
	/** Folded sessions by their heading's place; a search unfolds what it finds. */
	let folded = $state<Record<string, boolean>>({});
	const foldKey = (at: number | null) => String(at ?? 'none');
	const headings = $derived(journalHeadings(value));
	const orphans = $derived(orphanSessions(cards, headings));
	const grids: Record<string, NoteCardGrid | undefined> = $state({});
	/** The headings as they stood when the whole text was opened for editing. */
	let headingsBeforeEdit: string[] = [];

	function editAll(): void {
		headingsBeforeEdit = headings;
		editingAll = true;
	}

	function doneEditingAll(): void {
		editingAll = false;
		cards = followRenamedSessions(cards, headingsBeforeEdit, headings);
	}

	function add(): void {
		value = addJournalLine(value, adding);
		adding = '';
	}

	function startSession(): void {
		const next = journalSessionCount(value) + 1;
		value = startJournalSession(value, $_('combat.journal.session', { values: { n: next } }));
	}

	function editLine(at: number, text: string): void {
		editingAt = at;
		draft = text;
	}

	function commitLine(): void {
		if (editingAt === null) return;
		value = replaceJournalLine(value, editingAt, draft);
		editingAt = null;
	}

	function keyOnLine(event: KeyboardEvent): void {
		if (event.key === 'Escape') {
			event.preventDefault();
			editingAt = null;
		} else if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			commitLine();
		}
	}

	function removeLine(at: number): void {
		const before = value;
		value = removeJournalLine(value, at);
		toast($_('combat.journal.removed'), {
			action: { label: $_('combat.undo'), onClick: () => (value = before) },
		});
	}

	function toggleSearch(): void {
		searching = !searching;
		if (!searching) query = '';
	}
</script>

<section class="journal" aria-label={$_('combat.journal.title')}>
	{#if editingAll}
		<div class="journal-bar">
			<button class="pill-btn" onclick={doneEditingAll}>{$_('combat.bio.done')}</button>
		</div>
		<textarea
			class="text-field"
			aria-label={$_('combat.journal.title')}
			rows="6"
			bind:value
			use:growToFit
			use:takeFocus></textarea>
	{:else}
		<div class="journal-bar">
			<input
				class="text-field add"
				type="text"
				aria-label={$_('combat.journal.add')}
				placeholder={$_('combat.journal.add')}
				bind:value={adding}
				use:submitOnEnter={add}
			/>
			<button
				class="icon-button"
				aria-label={$_('combat.journal.search')}
				aria-pressed={searching}
				onclick={toggleSearch}
			>
				<Icon name="search" size={13} />
			</button>
		</div>
		{#if searching}
			<input
				class="text-field"
				type="search"
				aria-label={$_('combat.journal.search')}
				placeholder={$_('combat.journal.search')}
				bind:value={query}
				use:takeFocus
			/>
		{/if}
		{#each shown as session (foldKey(session.at))}
			{@const key = foldKey(session.at)}
			{@const open = !folded[key] || !!query.trim()}
			<div class="session">
				{#if session.heading !== null}
					<button class="session-head" aria-expanded={open} onclick={() => (folded[key] = open)}>
						<Icon name={open ? 'chevron-down' : 'chevron-right'} size={13} />
						<b>{session.heading}</b>
						<span class="count">{session.lines.length}</span>
					</button>
				{/if}
				{#if open}
					{#each session.lines as line (line.at)}
						{#if editingAt === line.at}
							<div class="line editing">
								<textarea
									class="text-field"
									aria-label={$_('combat.journal.editLine')}
									rows="2"
									bind:value={draft}
									use:growToFit
									use:takeFocus
									onkeydown={keyOnLine}
									onblur={commitLine}></textarea>
							</div>
						{:else}
							<div class="line">
								<button class="line-text" onclick={() => editLine(line.at, line.text)}>
									{line.text}
								</button>
								<button
									class="icon-button remove"
									aria-label={$_('combat.journal.remove')}
									onclick={() => removeLine(line.at)}
								>
									<Icon name="x" size={13} />
								</button>
							</div>
						{/if}
					{/each}
					{#if session.heading !== null}
						{@const heading = session.heading}
						<NoteCardGrid
							bind:this={grids[heading]}
							bind:cards
							shown={cardsOfSession(cards, heading)}
							sessions={headings}
							showSession={false}
						/>
						<button
							class="pill-btn add-card"
							onclick={() => grids[heading]?.add(NOTE_CARD_KIND.person, heading)}
						>
							<Icon name="plus" size={12} />
							{$_('combat.journal.addCard')}
						</button>
					{/if}
				{/if}
			</div>
		{:else}
			<p class="empty">
				{$_(query.trim() ? 'combat.journal.nothingFound' : 'combat.bio.notesEmpty')}
			</p>
		{/each}
		{#each orphans as heading (heading)}
			<div class="session">
				<span class="eyebrow">{$_('combat.journal.goneSession', { values: { heading } })}</span>
				<NoteCardGrid
					bind:this={grids[heading]}
					bind:cards
					shown={cardsOfSession(cards, heading)}
					sessions={headings}
					showSession={false}
				/>
			</div>
		{/each}
		<div class="journal-foot">
			<button class="pill-btn" onclick={startSession}>{$_('combat.journal.newSession')}</button>
			<button class="pill-btn" onclick={editAll}>
				{$_('combat.journal.editAll')}
			</button>
		</div>
	{/if}
</section>

<style>
	.journal {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.journal-bar,
	.journal-foot {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.journal-bar .pill-btn {
		margin-inline-start: auto;
	}
	.add {
		flex: 1;
		min-width: 0;
	}
	.session-head {
		all: unset;
		box-sizing: border-box;
		cursor: pointer;
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		width: 100%;
		padding: var(--space-1) 0;
		font-family: var(--font-display);
		color: var(--color-text);
	}
	.session-head:focus-visible {
		outline: var(--focus-ring);
	}
	.count {
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.line {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-1-5) var(--space-2);
		border-radius: var(--radius);
		border-top: var(--border-thin) solid var(--color-border);
	}
	.line:hover,
	.line:focus-within {
		background: var(--color-surface-2);
	}
	.line-text {
		all: unset;
		flex: 1;
		cursor: text;
		overflow-wrap: anywhere;
	}
	.line-text:focus-visible {
		outline: var(--focus-ring);
	}
	/* out of sight until the line is under the pointer or in focus; a finger has no hover, so there
	   it always stands */
	.remove {
		opacity: 0;
	}
	.line:hover .remove,
	.line:focus-within .remove {
		opacity: 1;
	}
	@media (--finger) {
		.remove {
			opacity: 1;
		}
	}
	.editing textarea {
		width: 100%;
		box-sizing: border-box;
		font: inherit;
		resize: none;
	}
	textarea {
		resize: vertical;
	}
	.session {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.add-card {
		align-self: flex-start;
		margin-top: var(--space-1-5);
	}
	.empty {
		margin: 0;
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}
</style>
