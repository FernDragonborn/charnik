<script lang="ts">
	// A fork and the shipped row it copies point to each other. On the fork the line turns to a warning
	// when a pack update changed the original after the fork was made, and Compare names the columns the
	// two now differ in; on the original it opens the player's own version.
	import { _ } from '#lib/i18n/index.ts';
	import { getUserStorage } from '#lib/storage/provider.ts';
	import { titleCase } from '#lib/util/format.ts';
	import { rowName, type ContentGraph, type LoadedRow } from '#lib/content/loader.ts';
	import { editionLabel } from '#lib/content/detail.ts';
	import { differingColumns } from '#lib/content/edition-pairs.ts';
	import { forksOf, historyOf, ROW_CHANGE_BY } from '#lib/content/row-history.ts';

	let {
		row,
		graph,
		onopen,
	}: { row: LoadedRow; graph: ContentGraph; onopen: (row: LoadedRow) => void } = $props();

	interface Tie {
		original: LoadedRow | null;
		originalChanged: boolean;
		forks: LoadedRow[];
	}
	let tie = $state<Tie>({ original: null, originalChanged: false, forks: [] });
	let comparing = $state(false);

	$effect(() => {
		const key = row.effectiveId;
		comparing = false;
		tie = { original: null, originalChanged: false, forks: [] };
		void readTie(key).then((found) => {
			if (key === row.effectiveId) tie = found;
		});
	});

	async function readTie(key: string): Promise<Tie> {
		const storage = getUserStorage();
		const forked = (await historyOf(storage, key)).findLast((c) => c.by === ROW_CHANGE_BY.fork);
		const original = forked?.from ? (graph.get(forked.from) ?? null) : null;
		const originalChanged =
			!!original &&
			!!forked &&
			(await historyOf(storage, original.effectiveId)).some(
				(c) => c.by === ROW_CHANGE_BY.pack && c.at > forked.at,
			);
		const forks = original
			? []
			: (await forksOf(storage, key)).flatMap((id) => graph.get(id) ?? []);
		return { original, originalChanged, forks };
	}

	const differences = $derived(
		tie.original
			? differingColumns(row, tie.original).map((column) =>
					$_(`contentField.${column}`, { default: titleCase(column.replace(/_/g, ' ')) }),
				)
			: [],
	);
</script>

{#if tie.original}
	{@const original = tie.original}
	<div class="fork-line" class:changed={tie.originalChanged}>
		<span class="fork-text">
			{$_('compendium.fork.yourVersion', {
				values: { name: rowName(original), edition: editionLabel(original.systems) },
			})}
			{#if tie.originalChanged}{$_('compendium.fork.originalChanged')}{/if}
		</span>
		<button class="hb-btn" aria-expanded={comparing} onclick={() => (comparing = !comparing)}
			>{$_('compendium.fork.compare')}</button
		>
		<button class="hb-btn" onclick={() => onopen(original)}
			>{$_('compendium.fork.openOriginal')}</button
		>
	</div>
	{#if comparing}
		<p class="fork-compare">
			{differences.length
				? $_('compendium.fork.differsIn', { values: { columns: differences.join(' · ') } })
				: $_('compendium.fork.same')}
		</p>
	{/if}
{:else}
	{#each tie.forks as fork (fork.effectiveId)}
		<div class="fork-line">
			<span class="fork-text">{$_('compendium.fork.youHaveOne')}</span>
			<button class="hb-btn" onclick={() => onopen(fork)}>{$_('compendium.fork.openYours')}</button>
		</div>
	{/each}
{/if}

<style>
	.fork-line {
		flex: 1 1 100%;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin-block: var(--space-2);
		padding: var(--space-2) var(--space-3);
		border-inline-start: 3px solid var(--color-border-strong);
		background: var(--color-surface-2);
		border-radius: 0 var(--radius) var(--radius) 0;
		font-size: var(--font-size-sm);
	}
	.fork-line.changed {
		border-inline-start-color: var(--color-warning);
	}
	.fork-text {
		flex: 1 1 16rem;
	}
	.fork-compare {
		flex: 1 1 100%;
		margin: 0 0 var(--space-2);
		font-size: var(--font-size-sm);
	}
</style>
