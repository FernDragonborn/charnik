<script lang="ts">
	// Spellbook manager (d-spellmgr) — same two-pane as the Compendium, plus per-spell
	// management: show-on-sheet (eye), pin, prepare (switch). Reuses EntryList + WikiDetail. All of it
	// edits the ACTIVE character through the Combat view-model, so a pin, a prepared spell and a cast
	// here are the ones Combat shows: prepared on the spellEntry, hidden in ui.spellsHidden, pinned
	// in ui.spellsPinned, and Cast is Combat's own cast — a slot spent, the dice rolled.
	import FacetMenu from '#lib/components/FacetMenu.svelte';
	import FacetChips from '#lib/components/FacetChips.svelte';
	import { matchesPicks, type FacetPicks } from '#lib/content/grouping.ts';
	import { foldForSearch } from '#lib/util/search-fold.ts';
	import { onMount } from 'svelte';
	import DiceIcon from '#lib/components/DiceIcon.svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { toast } from '#lib/toast/toast.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { sayText } from '#lib/util/say.ts';
	import { content, loadContentStore } from '#lib/content/store.svelte.ts';
	import { saveCharacterGuarded } from '#lib/character/store.svelte.ts';
	import { deriveSheet } from '#lib/character/derive.ts';
	import { spellEntries } from '#lib/character/spellcasting.ts';
	import { isRowActive } from '#lib/content/sources.svelte.ts';
	import { MINE_KIND } from '#lib/combat/mine.ts';
	import { preparedTalliesOf, canTogglePreparedFor } from '#lib/combat/helpers.ts';
	import PreparedCaps from '#lib/components/PreparedCaps.svelte';
	import { rowName, type LoadedRow } from '#lib/content/loader.ts';
	import type { Character } from '#lib/character/schema.ts';
	import { buildDetail } from '#lib/content/detail.ts';
	import { groupEntries, toEntryGroups } from '#lib/content/entry-list.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import EntryList from '#lib/components/EntryList.svelte';
	import WikiDetail from '#lib/components/WikiDetail.svelte';
	import Loading from '#lib/components/Loading.svelte';
	import NoCharacter from '#lib/components/NoCharacter.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import Switch from '#lib/components/Switch.svelte';
	import EyeToggle from '#lib/components/EyeToggle.svelte';
	import Pin from '#lib/components/Pin.svelte';
	import SlotPips from '#lib/components/SlotPips.svelte';
	import { combat } from '../combat/combat-view-model.svelte';
	import { prepState, spellRow } from '#lib/combat/spells.ts';
	import { casterForSpell } from '#lib/character/spell-attribution.ts';
	import { PACT_SLOT_KEY, spellbookCopyCost } from '#lib/rules/spellcasting.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { backCloses } from '#lib/actions/back-closes.ts';
	import DialogShell from '#lib/components/DialogShell.svelte';
	import { NARROW_WINDOW_QUERY } from '#lib/config/narrow-window.ts';
	import { MediaQuery } from 'svelte/reactivity';
	import { untrack } from 'svelte';

	type SpellEntry = Character['build']['spells'][number];

	const graph = $derived(content.graph); // shared reactive store → live refresh re-renders the list
	let character = $state<Character | null>(null);
	let query = $state('');
	let selected = $state<LoadedRow | null>(null);
	let filter = $state<'all' | 'prepared' | 'pinned'>('all');
	// a narrow window has no room for the article beside the list: a pressed row opens it over the list,
	// which keeps its place, and the system Back closes it
	const narrow = new MediaQuery(NARROW_WINDOW_QUERY);
	let reading = $state(false);
	const readingOver = $derived(narrow.current && reading && !!selected);
	const stopReading = () => (reading = false);
	$effect(() => {
		if (readingOver) return untrack(() => backCloses(stopReading));
	});
	let copyFor = $state<string | null>(null);
	let savingCopy = $state(false);
	// true once onMount resolves — lets the markup tell "still loading" apart from "loaded, no
	// character" (the user deleted the demo and has none of their own → the empty state).
	let loaded = $state(false);

	onMount(async () => {
		const g = await loadContentStore();
		if (!g) return; // content load failed — error surfaces via the content store
		// the ACTIVE character, held by the Combat view-model: the same instance Combat edits, so a
		// cast here spends the slot Combat shows
		await combat.load();
		character = combat.character;
		loaded = true;
	});

	// show-on-sheet = NOT hidden. The eye writes ui.spellsHidden (effectiveIds) and persists, so the
	// combat spell list (which filters on the same field) hides it live.
	const isHidden = (id: string) => character?.ui.spellsHidden.includes(id) ?? false;
	function toggleHidden(id: string) {
		if (!character) return;
		character.ui.spellsHidden = isHidden(id)
			? character.ui.spellsHidden.filter((x) => x !== id)
			: [...character.ui.spellsHidden, id];
		void saveCharacterGuarded(character);
	}

	// resolved {spellEntry, row} pairs + a lookup by effectiveId for the toggles
	const resolved = $derived.by(() => {
		if (!graph || !character) return [] as { entry: SpellEntry; row: LoadedRow }[];
		const g = graph;
		return spellEntries(character, sheet)
			.map((entry) => ({ entry, row: g.get(entry.spell) }))
			.filter((x): x is { entry: SpellEntry; row: LoadedRow } => !!x.row);
	});
	const entryOf = $derived(new Map(resolved.map((x) => [x.row.effectiveId, x.entry])));
	const isPrepared = (e: SpellEntry) => e.prepared || e.alwaysPrepared;
	const sheet = $derived(graph && character ? deriveSheet(character, graph, isRowActive) : null);
	const books = $derived(sheet?.spellcasting.classes.filter((caster) => caster.spellbook) ?? []);
	const copyBook = $derived(books.find((book) => book.classEffectiveId === copyFor));
	const copyable = $derived.by(() => {
		const book = copyBook;
		if (!book || !character || !graph) return [];
		const access = new Set(book.accessSpellIds);
		return graph
			.list('spell', { system: character.system })
			.filter(
				(row) =>
					isRowActive(row) &&
					access.has(row.effectiveId) &&
					!entryOf.has(row.effectiveId) &&
					row.data.level > 0 &&
					row.data.level <= book.maxSpellLevel,
			);
	});

	function startCopy(caster: string | null) {
		copyFor = caster;
		picks = {};
		query = '';
		selected = null;
	}

	async function copySpell() {
		const current = character;
		const row = selected;
		if (
			savingCopy ||
			!current ||
			!copyBook ||
			!row ||
			!copyable.some((spell) => spell.effectiveId === row.effectiveId)
		)
			return;
		const entry: SpellEntry = {
			spell: row.effectiveId,
			prepared: false,
			alwaysPrepared: false,
			spellbook: { caster: copyBook.classEffectiveId, copied: true },
		};
		current.build.spells.push(entry);
		savingCopy = true;
		const saved = await saveCharacterGuarded(current);
		savingCopy = false;
		if (!saved) {
			current.build.spells = current.build.spells.filter((spell) => spell.spell !== entry.spell);
			return;
		}
		startCopy(null);
		filter = 'all';
		selected = row;
	}

	async function removeCopy() {
		const current = character;
		const entry = selEntry;
		if (savingCopy || !current || !entry?.spellbook?.copied) return;
		const index = current.build.spells.findIndex((spell) => spell.spell === entry.spell);
		if (index < 0) return;
		current.build.spells.splice(index, 1);
		savingCopy = true;
		const saved = await saveCharacterGuarded(current);
		savingCopy = false;
		if (saved) selected = null;
		else current.build.spells.splice(index, 0, entry);
	}

	let picks = $state<FacetPicks>({});
	const pool = $derived(copyBook ? copyable : resolved.map(({ row }) => row));
	const rows = $derived.by(() => {
		const q = foldForSearch(query.trim());
		const found = copyBook
			? copyable.filter((row) => !q || foldForSearch(rowName(row)).includes(q))
			: resolved
					.filter(({ entry, row }) => {
						if (q && !foldForSearch(rowName(row)).includes(q)) return false;
						if (filter === 'prepared' && !isPrepared(entry)) return false;
						if (filter === 'pinned' && !isPinned(row.effectiveId)) return false;
						return true;
					})
					.map((x) => x.row);
		return found.filter((row) => matchesPicks(row, picks, graph));
	});
	const groups = $derived(toEntryGroups(groupEntries(rows, 'spell', $_), (r) => rowName(r), $_));

	const detail = $derived(
		selected ? buildDetail(selected, 'spell', { locale: app.activeLocale }) : null,
	);
	const selEntry = $derived(selected ? entryOf.get(selected.effectiveId) : undefined);
	// A18-tail: per-class prepared accounting (attribute each prepared spell to the class that grants
	// it). Single caster collapses to one row; multiclass shows + enforces a cap per class.
	const preparedTallies = $derived(preparedTalliesOf(character, sheet, graph));

	function togglePrepare(id: string) {
		const e = entryOf.get(id);
		// A18-tail: per-class cap gate via the ONE shared seam (identical in the combat sheet, D13)
		const res = canTogglePreparedFor({
			spells: character ? spellEntries(character, sheet) : [],
			sheet,
			graph,
			entry: e,
			spellRef: id,
		});
		if (!res.ok) {
			if (res.message) toast(sayText(res.message, $_));
			return;
		}
		if (e) e.prepared = !e.prepared;
		if (character) void saveCharacterGuarded(character);
	}
	const isPinned = (id: string) => combat.mine.isPinned(MINE_KIND.spell, id);
	function togglePin(id: string) {
		if (!character) return;
		combat.mine.togglePin(MINE_KIND.spell, id);
		void saveCharacterGuarded(character);
	}
	/** Cast the selected spell the way Combat does: its row as Combat builds it, through Combat. */
	function cast(event: Event) {
		const entry = selected ? entryOf.get(selected.effectiveId) : undefined;
		if (!graph || !selected || !entry) return;
		const row = spellRow(graph, selected.effectiveId, prepState(entry), {
			charLevel: sheet?.level ?? 1,
			locale: app.activeLocale,
			caster: casterForSpell(sheet, selected.effectiveId),
		});
		if (row) combat.cast(row, event, { ritual: !isPrepared(entry) && row.ritualCast });
	}
	// the slot pools beside the prepared count, so the slot a cast takes is seen to go
	const slotPools = $derived(
		(sheet?.spellcasting.pools ?? []).flatMap((pool) =>
			pool.spellLevel === undefined
				? []
				: [
						{
							key: pool.forcedUpcast ? PACT_SLOT_KEY : String(pool.spellLevel),
							label: $_(pool.forcedUpcast ? 'combat.spells.pactMagic' : 'spellLevel.nth', {
								values: { level: pool.spellLevel },
							}),
							full: pool.max,
							spent:
								character?.play.spellSlotsSpent[
									pool.forcedUpcast ? PACT_SLOT_KEY : String(pool.spellLevel)
								] ?? 0,
						},
					],
		),
	);
</script>

<svelte:head><title>{$_('nav.spellbook')} — Charnik</title></svelte:head>

{#if loaded && !character}
	<NoCharacter />
{:else if !graph || !character}
	<Loading message={$_('spellbook.loading')} error={content.error} />
{:else}
	<div class="mgrhead">
		<h1>{$_('spellbook.title')}</h1>
		<span class="prepared-count">
			<PreparedCaps tallies={preparedTallies} /> · {$_('spellbook.known', {
				values: { count: resolved.length },
			})}
		</span>
		{#each slotPools as pool (pool.key)}
			<span class="slot-pool">
				{pool.label}
				<SlotPips full={pool.full} spent={pool.spent} title={$_('combat.spells.slotPip')} />
			</span>
		{/each}
		<span class="spacer"></span>
		{#if copyBook}
			<button class="pill-btn" onclick={() => startCopy(null)}>{$_('app.cancel')}</button>
		{:else}
			{#each books as book (book.classEffectiveId)}
				{@const classRow = graph.get(book.classEffectiveId)}
				<button
					class="pill-btn"
					aria-label={$_('spellbook.copyFor', {
						values: { class: classRow ? rowName(classRow) : book.className },
					})}
					onclick={() => startCopy(book.classEffectiveId)}
				>
					{$_('spellbook.copy')}
				</button>
			{/each}
		{/if}

		<button class="cta" onclick={() => goto(resolve(`combat`))}>{$_('spellbook.done')}</button>
	</div>

	<div class="two-column">
		<EntryList
			{groups}
			bind:searchValue={query}
			searchPlaceholder={$_(copyBook ? 'spellbook.searchCopy' : 'spellbook.search')}
			selectedId={selected?.effectiveId ?? null}
			onselect={(e) => {
				selected = e.row;
				reading = true;
			}}
		>
			{#snippet filters()}
				{#if !copyBook}
					<Chip active={filter === 'all'} onclick={() => (filter = 'all')}>
						{$_('spellbook.filterAll')}
					</Chip>

					<Chip active={filter === 'prepared'} onclick={() => (filter = 'prepared')}>
						{$_('spellbook.filterPrepared')}
					</Chip>

					<Chip active={filter === 'pinned'} onclick={() => (filter = 'pinned')}>
						{$_('combat.mine.pinned')}
					</Chip>
				{/if}
				<FacetMenu type="spell" {pool} {graph} bind:picks shown={rows.length} />
				<FacetChips type="spell" {graph} bind:picks />
			{/snippet}
			{#snippet leading(e)}
				{#if !copyBook}
					<EyeToggle
						on={!isHidden(e.id)}
						title={$_('spellbook.showOnSheet')}
						onclick={() => toggleHidden(e.id)}
					/>
				{/if}
				<Pin
					on={isPinned(e.id)}
					title={$_(isPinned(e.id) ? 'combat.rowMenu.unpin' : 'combat.rowMenu.pin')}
					onclick={() => togglePin(e.id)}
				/>
			{/snippet}
			{#snippet trailing(e)}
				{#if !copyBook}
					{@const en = entryOf.get(e.id)}
					<Switch
						on={en ? isPrepared(en) : false}
						lock={en?.alwaysPrepared ?? false}
						title={$_(en?.alwaysPrepared ? 'spellbook.alwaysPrepared' : 'spellbook.prepare')}
						onclick={() => togglePrepare(e.id)}
					/>
				{/if}
			{/snippet}
		</EntryList>

		{#if !narrow.current}{@render article()}{/if}
	</div>
	{#if readingOver && selected}
		<DialogShell
			titleId="spellbook-article"
			title={rowName(selected)}
			width="100%"
			bottom
			onDismiss={stopReading}
		>
			<div class="dialog-body over-list">{@render article()}</div>
		</DialogShell>
	{/if}
{/if}

{#snippet article()}
	<WikiDetail {detail}>
		{#snippet actions()}
			{#if copyBook}
				<button class="cta" onclick={copySpell}>{$_('spellbook.copy')}</button>
				{#if selected?.type === 'spell'}
					{@const school = selected.data.school}
					{@const rate = copyBook.spellbook?.copyRates.find((rate) => rate.school === school)}
					{@const source = rate ? graph?.get(rate.source) : undefined}
					<span class="subtext" use:provenance={source ? rowName(source) : ''}>
						{$_('spellbook.copyCost', {
							values: spellbookCopyCost(selected.data.level, rate?.percent),
						})}
					</span>
				{/if}
			{:else}
				{@const caster = selected ? casterForSpell(sheet, selected.effectiveId) : undefined}
				{@const bookUnprepared =
					!!caster?.spellbook &&
					selected?.type === 'spell' &&
					selected.data.level > 0 &&
					(!selEntry || !isPrepared(selEntry))}
				{@const ritual = selected?.type === 'spell' && selected.data.ritual}
				<button class="cta" disabled={bookUnprepared && !ritual} onclick={cast}>
					<DiceIcon size={14} />
					{$_(bookUnprepared && ritual ? 'spellbook.castRitual' : 'spellbook.cast')}
				</button>
				<span class="detail-toggle">
					{$_('spellbook.detailPrepared')}
					<Switch
						on={selEntry ? isPrepared(selEntry) : false}
						lock={selEntry?.alwaysPrepared ?? false}
						onclick={() => selected && togglePrepare(selected.effectiveId)}
					/>
				</span>
				<span class="detail-toggle">
					{$_('spellbook.showOnSheet')}
					<Switch
						on={selected ? !isHidden(selected.effectiveId) : false}
						onclick={() => selected && toggleHidden(selected.effectiveId)}
					/>
				</span>
				<span class="detail-toggle">
					{$_('combat.mine.pinned')}
					<Switch
						on={selected ? isPinned(selected.effectiveId) : false}
						onclick={() => selected && togglePin(selected.effectiveId)}
					/>
				</span>
				{#if selEntry?.spellbook?.copied}
					<button class="pill-btn" onclick={removeCopy}>{$_('spellbook.removeCopy')}</button>
				{/if}
			{/if}
		{/snippet}
	</WikiDetail>
{/snippet}

<style>
	.mgrhead {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		margin: calc(-1 * var(--space-3)) 0 var(--space-3);
		flex-wrap: wrap;
	}
	.mgrhead h1 {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-2xl);
		margin: 0;
	}
	.prepared-count {
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.slot-pool {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1-5);
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.spacer {
		flex: 1;
	}
	/* display-font accent CTA — shared by the Done + Cast buttons (was two identical rules) */
	.cta {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-sm);
		border-radius: var(--radius);
		padding: var(--space-1-5) var(--space-4);
		cursor: pointer;
		background: var(--color-accent-deep);
		border: var(--border-thin) solid var(--color-accent-deep);
		color: var(--color-accent-text);
	}
	.two-column {
		display: grid;
		grid-template-columns: minmax(300px, 390px) 1fr;
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-lg);
		overflow: hidden;
		height: calc(100vh - 175px);
		min-height: 560px;
	}
	/* the dialog's own head names the spell, and its body brings the room around it */
	.over-list :global(.detail-body) {
		padding: 0;
	}
	.over-list :global(.detail-body h1) {
		display: none;
	}
	.detail-toggle {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-sm);
		color: var(--color-text);
	}
	/* one column as tall as its list: the page scrolls, so neither the frame nor the list may be a
	   scroll area of its own — with nothing to scroll, it would still keep a finger's drag that starts
	   on a row from reaching the page (every scroll area stops at its ends, `app.css`) */
	@media (max-width: 700px) {
		.two-column {
			grid-template-columns: 1fr;
			height: auto;
			overflow: clip;
		}
		.two-column :global(.rows) {
			overflow: visible;
		}
	}
</style>
