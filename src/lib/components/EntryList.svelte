<script lang="ts" generics="T">
	// Left-pane list (d-spellmgr design): search + optional filter chips + grouped rows.
	// Each row shows a name + meta sub-line; `leading`/`trailing` snippets add per-row controls
	// (Spellbook: eye/pin + prepare toggle). Compendium passes none → a plain browsable list.
	import Icon from './Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { walkOptions, optionDomId } from '#lib/util/option-walk.ts';
	import type { Snippet } from 'svelte';
	import type { Entry } from '#lib/content/entry-list.ts';

	let {
		groups,
		selectedId = null,
		onselect,
		searchValue = $bindable(''),
		searchPlaceholder,
		showEdition = false,
		emptyHint = '',
		filters,
		leading,
		trailing,
	}: {
		groups: { label: string; entries: Entry<T>[] }[];
		selectedId?: string | null;
		onselect: (e: Entry<T>) => void;
		searchValue?: string;
		/** Defaults to the shared “Search…” — a list names what it searches where that helps. */
		searchPlaceholder?: string;
		showEdition?: boolean;
		/** What to try when nothing matched. */
		emptyHint?: string;
		filters?: Snippet;
		leading?: Snippet<[Entry<T>]>;
		trailing?: Snippet<[Entry<T>]>;
	} = $props();

	/*
	 * The list is operated from the SEARCH BOX (ui.md §5, and the command palette's own shape): the
	 * caret stays where the typing is, ↑/↓ move a highlight the input names through
	 * `aria-activedescendant`, and Enter does what a left click on the highlighted row does. The rows
	 * are not tab stops — a roving one over five hundred of them is a worse answer than the combobox
	 * contract, and the per-row controls a Spellbook row carries stay tabbable on their own.
	 */
	const uid = $props.id();
	const listId = `${uid}-rows`;
	const ids = $derived(groups.flatMap((g) => g.entries.map((e) => e.id)));
	let highlightId = $state<string | null>(null);
	/** The highlight, as long as the current search still shows it — narrowing the list must not leave
	 *  the input naming a row that is no longer there. */
	const activeId = $derived(highlightId && ids.includes(highlightId) ? highlightId : null);
	const rowId = (id: string) => optionDomId(uid, id);
	const entryOf = (id: string) => groups.flatMap((g) => g.entries).find((e) => e.id === id);

	const keepFromRow = (event: MouseEvent) => event.stopPropagation();

	function onSearchKeydown(event: KeyboardEvent): void {
		walkOptions(event, {
			ids,
			previewId: activeId,
			// Home and End stay with the caret, the same call the builder's search box makes
			jumpKeys: false,
			onpreview: (id) => {
				highlightId = id;
				document.getElementById(rowId(id))?.scrollIntoView({ block: 'nearest' });
			},
			onenter: (id) => {
				const entry = entryOf(id);
				if (entry) onselect(entry);
			},
		});
	}
</script>

{#snippet nothing()}
	<div class="section eyebrow" role="presentation"><span>{$_('app.noMatches')}</span></div>
	{#if emptyHint}<p class="empty-hint" role="presentation">{emptyHint}</p>{/if}
{/snippet}

<div class="list" data-region>
	<div class="lsearch">
		<span class="search-icon"><Icon name="search" size={13} /></span><input
			placeholder={searchPlaceholder ?? $_('app.search')}
			bind:value={searchValue}
			role="combobox"
			aria-expanded="true"
			aria-controls={listId}
			aria-activedescendant={activeId ? rowId(activeId) : undefined}
			onkeydown={onSearchKeydown}
		/>
	</div>
	{#if filters}<div class="lfilter">{@render filters()}</div>{/if}
	<div class="rows scroll-steady" id={listId} role="listbox" tabindex="-1">
		{#each groups as g (g.label)}
			{#if g.label}<div class="section eyebrow" role="presentation">
					<span>{g.label}</span>
				</div>{/if}
			{#each g.entries as e (e.id)}
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<div
					class="entry-row"
					class:selected={e.id === selectedId}
					class:highlighted={e.id === activeId}
					id={rowId(e.id)}
					role="option"
					tabindex="-1"
					aria-selected={e.id === selectedId}
					onclick={() => onselect(e)}
				>
					<!-- a press among the row's own buttons is theirs, near misses too: it never opens the row -->
					{#if leading}<span class="acts" onclick={keepFromRow} role="presentation">
							{@render leading(e)}
						</span>{/if}
					<span class="entry-name">
						<b>{e.name}</b>{#if e.meta}<small>{e.meta}</small>{/if}
					</span>
					{#if e.editions}
						<!-- marks, not buttons: an option holds no control; the article switches (`internals/content.md` ▸ One article, two editions) -->
						<span class="edition-chips">
							{#each e.editions as edition (edition.label)}<span
									class="edition-chip"
									class:current={edition.current}
								>
									{edition.label}
								</span>{/each}
						</span>
					{:else if showEdition && e.edition}<span class="edition-tag">{e.edition}</span>{/if}
					{#if trailing}<span class="acts" onclick={keepFromRow} role="presentation">
							{@render trailing(e)}
						</span>{/if}
				</div>
			{:else}
				{@render nothing()}
			{/each}
		{:else}
			{@render nothing()}
		{/each}
	</div>
</div>

<style>
	.empty-hint {
		margin: 0;
		padding: 0 var(--space-3) var(--space-3);
		color: var(--color-text-muted);
		font-size: var(--font-size-sm);
	}
	.list {
		border-inline-end: var(--border-thin) solid var(--color-border);
		background: var(--color-surface);
		display: flex;
		flex-direction: column;
		min-height: 0;
	}
	.lsearch {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding-inline: var(--space-3);
		border-bottom: var(--border-thin) solid var(--color-border);
		font-size: var(--font-size-sm);
	}
	/* the height is the input's own padding, not the row's: a press anywhere on the row that looks like
	   the field lands in it, where a padded row left a 20px strip that took the focus */
	.lsearch input {
		all: unset;
		flex: 1;
		padding-block: var(--space-3);
		color: var(--color-text);
	}
	/* `all: unset` takes the input's ring away, and the row is the field the eye looks for */
	.lsearch:focus-within {
		outline: var(--focus-ring);
		outline-offset: calc(-1 * var(--focus-offset));
	}
	.lsearch .search-icon {
		color: var(--color-text-muted);
	}
	.lfilter {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1-5);
		padding: var(--space-2) var(--space-3);
		border-bottom: var(--border-thin) solid var(--color-border);
	}
	.rows {
		overflow: auto;
		flex: 1;
	}
	.section {
		font-size: var(--font-size-micro);
		padding: var(--space-2-5) var(--space-3) var(--space-1);
		display: flex;
		justify-content: space-between;
	}
	.entry-row {
		display: flex;
		align-items: center;
		gap: var(--space-2-5);
		padding: var(--space-2) var(--space-3);
		border-top: var(--border-thin) solid var(--color-border);
		cursor: pointer;
	}
	.entry-row:hover {
		background: var(--color-surface-2);
	}
	.entry-row.selected {
		background: var(--color-surface-2);
		box-shadow: inset 3px 0 0 var(--color-accent);
	}
	/* where the keyboard is, which is not the same fact as which row is open — a walk moves the
	   highlight without selecting anything, so the two must not wear one look */
	.entry-row.highlighted {
		background: var(--color-surface-2);
		outline: var(--border-thin) solid var(--color-border-strong);
		outline-offset: -1px;
	}
	.acts {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		flex: none;
	}
	/* a finger's button is as tall as the row and a touch wide, and what it shows keeps its size */
	@media (--finger) {
		.entry-row {
			min-height: var(--size-touch);
			padding-block: 0;
		}
		.acts {
			align-self: stretch;
			gap: 0;
		}
		.acts :global(button) {
			position: relative;
			margin-inline: var(--space-2-5);
		}
		/* `::before`: a switch draws its knob with `::after` */
		.acts :global(button)::before {
			content: '';
			position: absolute;
			inset-block: calc((100% - var(--size-touch)) / 2);
			inset-inline: calc(-1 * var(--space-2-5));
		}
	}
	.edition-chips {
		flex: none;
		display: inline-flex;
		gap: var(--space-1);
	}
	.edition-chip {
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-full);
		padding: 0 var(--space-1-5);
		white-space: nowrap;
	}
	.edition-chip.current {
		color: var(--color-text);
		border-color: var(--color-accent);
	}
	.edition-tag {
		flex: none;
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		letter-spacing: 0.04em;
		color: var(--color-text-muted);
		white-space: nowrap;
	}
	.entry-name {
		flex: 1;
		min-width: 0;
	}
	.entry-name b {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-sm);
	}
	.entry-name small {
		display: block;
		color: var(--color-text-muted);
		font-size: var(--font-size-xs);
		font-family: var(--font-mono);
	}
</style>
