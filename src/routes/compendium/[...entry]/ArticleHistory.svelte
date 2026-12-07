<script lang="ts">
	// What the app has seen happen to one row, newest first: pack updates, the player's own edits, and
	// the fork that made it. A row from before the record began has no entries, and says so.
	import { _ } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { getUserStorage } from '#lib/storage/provider.ts';
	import { titleCase } from '#lib/util/format.ts';
	import { historyOf, ROW_CHANGE_BY, type RowChange } from '#lib/content/row-history.ts';

	let { rowKey }: { rowKey: string } = $props();

	let changes = $state<RowChange[] | null>(null);
	$effect(() => {
		const key = rowKey;
		changes = null;
		void historyOf(getUserStorage(), key).then((found) => {
			if (key === rowKey) changes = [...found].reverse();
		});
	});

	/** A cell longer than this is prose: the line names the column and leaves the words to the article. */
	const SHORT_CELL = 40;
	const columnLabel = (column: string) =>
		$_(`contentField.${column}`, { default: titleCase(column.replace(/_/g, ' ')) });
	const when = (at: string) =>
		new Date(at).toLocaleDateString(app.activeLocale, { dateStyle: 'medium' });
	function who(change: RowChange): string {
		if (change.by === ROW_CHANGE_BY.pack)
			return $_('compendium.history.byPack', { values: { pack: change.pack ?? '' } });
		if (change.by === ROW_CHANGE_BY.fork) return $_('compendium.history.byFork');
		return $_('compendium.history.byEdit');
	}
</script>

{#if changes === null}
	<!-- a read of one small file: nothing to say while it lands -->
{:else if changes.length === 0}
	<p class="muted">{$_('compendium.history.none')}</p>
{:else}
	<ol class="article-history">
		{#each changes as change, i (i)}
			<li>
				<b>{who(change)}</b> <span class="muted">· {when(change.at)}</span>
				{#each change.cells as cell (cell.column)}
					<div class="history-cell">
						<span class="muted">{columnLabel(cell.column)}</span>
						{#if cell.before.length <= SHORT_CELL && cell.after.length <= SHORT_CELL}
							<s class="history-before">{cell.before || '—'}</s> →
							<span class="history-after">{cell.after || '—'}</span>
						{:else}
							{$_('compendium.history.proseChanged')}
						{/if}
					</div>
				{/each}
			</li>
		{/each}
	</ol>
{/if}

<style>
	.article-history {
		list-style: none;
		margin: var(--space-3) 0 0;
		padding-inline-start: var(--space-3);
		border-inline-start: 2px solid var(--color-border-strong);
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.history-cell {
		font-size: var(--font-size-sm);
		margin-block-start: var(--space-1);
	}
	.history-before {
		color: var(--color-danger);
	}
	.history-after {
		color: var(--color-good);
	}
</style>
