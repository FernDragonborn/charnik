<script lang="ts">
	// The filters of one kind of article behind one press: every facet the list can be narrowed by,
	// and the way back to the list, which says how many it now holds.
	import BookSwitches from './BookSwitches.svelte';
	import Chip from './Chip.svelte';
	import { detailsMenu } from '#lib/actions/detailsMenu.ts';
	import {
		distinctValues,
		filtersFor,
		matchesPicks,
		pickedCount,
		togglePick,
		valueLabel,
		type FacetPicks,
	} from '#lib/content/grouping.ts';
	import type { ContentGraph, LoadedRow } from '#lib/content/loader.ts';
	import type { ContentType } from '#lib/content/schemas.ts';
	import { sourceConfig } from '#lib/content/sources.svelte.ts';
	import { _ } from '#lib/i18n/index.ts';

	let {
		type,
		pool,
		graph,
		picks = $bindable(),
		shown,
		books = [],
		onshow,
	}: {
		type: ContentType;
		/** the rows the values are offered from, before any filter */
		pool: LoadedRow[];
		graph: ContentGraph | null;
		picks: FacetPicks;
		/** how many entries the list holds under these picks */
		shown: number;
		/** the books this list draws from, switched on or off here; none where the list has no such say */
		books?: readonly string[];
		/** the way back to the list, where the menu stands inside something else that covers it */
		onshow?: () => void;
	} = $props();

	let open = $state(false);
	const booksOff = $derived(
		books.filter((book) => sourceConfig.disabledSources.includes(book)).length,
	);
	// one book, and it is on: there is nothing to put aside
	const switchesBooks = $derived(books.length > 1 || booksOff > 0);
	// a facet every row answers alike narrows nothing, so it is not offered
	const facets = $derived(
		filtersFor(type)
			// the switches below name the same books, so the facet would ask one question twice
			.filter((facet) => !(switchesBooks && facet.key === 'source'))
			.map((facet) => ({ ...facet, values: distinctValues(pool, facet.key, graph) }))
			.filter(
				(facet) =>
					facet.values.length > 1 ||
					picks[facet.key]?.length ||
					pool.some((row) => !matchesPicks(row, { [facet.key]: facet.values }, graph)),
			),
	);
	const count = $derived(pickedCount(picks) + booksOff);
</script>

{#if facets.length || switchesBooks}
	<details class="disclosure" bind:open use:detailsMenu>
		<summary class="pill-btn">{$_('compendium.filter')}{count ? ` · ${count}` : ''}</summary>
		<div class="dropdown-menu wide">
			<div class="facets scroll-steady">
				{#each facets as facet (facet.key)}
					<div class="dropdown-section eyebrow">{$_(facet.labelKey)}</div>
					<div class="facet-values">
						{#each facet.values as value (value)}
							<Chip
								active={picks[facet.key]?.includes(value) ?? false}
								onclick={() => (picks = togglePick(picks, facet.key, value))}
							>
								{valueLabel(value, facet.key, { type, t: $_, graph })}
							</Chip>
						{/each}
					</div>
				{/each}
				{#if switchesBooks}<BookSwitches {books} />{/if}
			</div>
			<div class="facet-foot">
				<button
					class="btn primary"
					onclick={() => {
						open = false;
						onshow?.();
					}}
				>
					{$_('compendium.showFiltered', { values: { count: shown } })}
				</button>
				{#if pickedCount(picks)}
					<button class="btn ghost" onclick={() => (picks = {})}>
						{$_('compendium.clearFilters')}
					</button>
				{/if}
			</div>
		</div>
	</details>
{/if}

<style>
	.wide {
		width: max(320px, 100%);
		max-width: 460px;
	}
	.dropdown-section {
		font-size: var(--font-size-micro);
		margin: var(--space-1-5) var(--space-1) 0;
	}
	/* a menu this wide, opened half-way along a narrow row, runs off its edge: it takes the row's own
	   width instead, so the row it stands in is positioned */
	@media (--narrow-window) {
		.disclosure {
			position: static;
		}
		.wide {
			width: auto;
			max-width: none;
			inset-inline: 0;
		}
	}
	.facets {
		max-height: 46vh;
		overflow-y: auto;
	}
	.facet-values {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
		padding: var(--space-1) var(--space-1) var(--space-2);
	}
	.facet-foot {
		display: flex;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-1) var(--space-1);
		border-top: var(--border-thin) solid var(--color-border);
	}
</style>
