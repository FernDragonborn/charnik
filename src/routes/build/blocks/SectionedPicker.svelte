<script lang="ts">
	// The two big pickers — spells (658) and items (773). Their grouping key (spell level, item
	// category) is STRUCTURE, not a filter (ui.md §4): collapsible sticky sections, every header
	// always visible with its counts, everything collapsed by default. A filter that hides the rest
	// reads as being cut off from the list; a section does not, because nothing went anywhere.
	//
	// Reading and taking are separate controls (§6): the toggle on the left takes the row — the same
	// slot, and the same gold, as the spellbook's prepared switch and SkillRows' proficiency dot — and
	// the row body opens the article. Hover teases it (PickerPeek), a click reads it (PickerCard).
	import { wheelSideways } from '#lib/actions/wheelSideways.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { untrack, type Snippet } from 'svelte';
	import type { LoadedRow } from '#lib/content/loader.ts';
	import type { DetailModel } from '#lib/content/detail.ts';
	import { filterByName, pickerMeta, rowName, rowText } from '../rows';
	import { PickerReading } from '../picker-reading.svelte';
	import { entryElement } from '../card-placement';
	import PickerSearch from './PickerSearch.svelte';
	import PickerCard from './PickerCard.svelte';
	import PickerPeek from './PickerPeek.svelte';

	let {
		sections,
		query = $bindable(''),
		previewId,
		takenIds,
		onpreview,
		ontake,
		detail,
		placeholder,
		beside,
		controls,
		initiallyOpen = [],
		askedKey = null,
		playStack,
	}: {
		/** Pre-sorted; `key` is stable across a re-filter so an open section stays open. */
		sections: { key: string; label: string; rows: LoadedRow[]; note?: string }[];
		query?: string;
		previewId: string | null;
		takenIds: string[];
		onpreview: (id: string) => void;
		/** `control` is the row's own button: where a question about the taken row opens, whichever way
		 *  it was taken — the card's Take is gone with its card by then. */
		ontake: (id: string, control: HTMLElement) => void;
		detail: DetailModel | null;
		placeholder: string;
		/** A switch over what the list holds, on the search's own line where the two fit. */
		beside?: Snippet;
		/** Caps and filter chips — what narrows the pool genuinely, supplied by the pane that knows
		 *  which narrowing its content type has. */
		controls?: Snippet;
		/** Sections that open expanded: everything starts collapsed (§4) except a short list worth
		 *  seeing before anything is typed. */
		initiallyOpen?: string[];
		/** The one section a guided step is about: arriving at it opens that section and folds the
		 *  rest, which the player may open again. */
		askedKey?: string | null;
		/** A playing inventory uses the row for adding and shows a reverse control for owned stacks. */
		playStack?: { quantityOf: (id: string) => number; removeOne: (id: string) => void };
	} = $props();

	const taken = $derived(new Set(takenIds));
	const isTaken = (id: string) => (playStack ? playStack.quantityOf(id) > 0 : taken.has(id));
	let list = $state<HTMLElement | null>(null);
	// the opening state only: from here on the player opens and closes them
	let openKeys = $state<string[]>(untrack(() => [...initiallyOpen]));
	$effect(() => {
		if (askedKey !== null) openKeys = [askedKey];
	});
	/** The row the pointer or focus is teasing. Stands down entirely while the card is open. */
	let peeking = $state<string | null>(null);
	/** Which section headers the rail should light, recomputed on scroll (scroll-spy). */
	let hereKey = $state<string | null>(null);

	const trimmed = $derived(query.trim().toLowerCase());
	const shown = $derived(
		sections
			.map((s) => ({ ...s, rows: filterByName(s.rows, query) }))
			.filter((s) => !trimmed || s.rows.length),
	);
	/** A collapsed section must never hide a search match (§5), so typing forces everything open. */
	const isOpen = (key: string) => !!trimmed || openKeys.includes(key);
	/**
	 * Expand/collapse-all reads what the USER opened, not what the query forced open.
	 *
	 * Off the rendered state, any query made this true: the button read "Collapse all", clicking it
	 * changed nothing on screen — and threw away every section the user had opened, so clearing the
	 * query collapsed the lot.
	 */
	const allOpen = $derived(shown.length > 0 && shown.every((s) => openKeys.includes(s.key)));
	/** The rows the keyboard can reach — only what is actually rendered. */
	const walkable = $derived(shown.filter((s) => isOpen(s.key)).flatMap((s) => s.rows));
	/**
	 * The ONE row whose controls are tab stops (roving tabindex).
	 *
	 * Every rendered row used to be two of them, so Tab through an open spell picker was 1316 stops
	 * before the pane after it. The highlighted row holds them instead, and with no highlight the
	 * first row does — a grid nothing can be tabbed into is the other way to make the take toggle
	 * unreachable.
	 */
	const tabRowId = $derived(
		(previewId && walkable.some((r) => r.effectiveId === previewId)
			? previewId
			: walkable[0]?.effectiveId) ?? null,
	);
	const peekRow = $derived(walkable.find((r) => r.effectiveId === peeking));
	const previewRow = $derived(
		sections.flatMap((s) => s.rows).find((r) => r.effectiveId === previewId),
	);

	/** Take a row. A row can stand in two sections, so a press says which of them it was made on. */
	function take(id: string, pressed?: HTMLElement) {
		if (!list) return;
		const row = pressed?.closest('[data-entry]') ?? entryElement(list, id);
		ontake(id, row.querySelector<HTMLElement>('button') ?? list);
	}

	function toggleSection(key: string) {
		openKeys = openKeys.includes(key) ? openKeys.filter((k) => k !== key) : [...openKeys, key];
	}

	/**
	 * Scroll a section to the top of the list.
	 *
	 * Live rects, never `offsetTop` arithmetic: `offsetTop` is measured from each element's own
	 * `offsetParent`, so `header.offsetTop - list.offsetTop` only cancels while both resolve to the
	 * same ancestor — one `position: relative` wrapper between them breaks it silently. The first
	 * section snaps to a true 0, because the list's padding otherwise leaves a sliver above it that
	 * you can still scroll up past.
	 */
	const LIST_PAD_TOP = 8; // matches .rows padding-top
	function scrollToSection(key: string) {
		const box = list?.querySelector<HTMLElement>(`[data-section="${CSS.escape(key)}"]`);
		if (!list || !box) return;
		const first = key === shown[0]?.key;
		const top = first
			? 0
			: list.scrollTop +
				box.getBoundingClientRect().top -
				list.getBoundingClientRect().top -
				LIST_PAD_TOP;
		list.scrollTo({ top, behavior: 'smooth' });
	}

	function jumpTo(key: string) {
		if (!openKeys.includes(key)) openKeys = [...openKeys, key];
		// the section has to exist in the DOM before it can be scrolled to
		requestAnimationFrame(() => scrollToSection(key));
	}

	/**
	 * The rail says where you ARE; it never cuts the list down. A section is current once its header
	 * has reached the top of the list's viewport.
	 *
	 * Measured once per FRAME, not once per scroll event: a wheel fires far more often than the
	 * screen repaints, and this reads a rect per section — fourteen of them in the item picker — so
	 * unthrottled it asks the browser for layout many times over for one visible result.
	 */
	// No `cancelAnimationFrame` on teardown, deliberately: `list` is `$state` under `bind:this`, so
	// Svelte nulls it on unmount and the guard below catches the frame that lands after.
	let spying = 0;
	function measure() {
		spying = 0;
		if (!list) return;
		const top = list.getBoundingClientRect().top;
		let current: string | null = null;
		for (const box of list.querySelectorAll<HTMLElement>('[data-section]'))
			if (box.getBoundingClientRect().top - top <= LIST_PAD_TOP + 2)
				current = box.dataset.section ?? null;
		hereKey = current;
	}
	function spy() {
		if (!spying) spying = requestAnimationFrame(measure);
	}

	// reading + the keyboard walk are the same contract in both pickers — see `picker-reading`.
	// The id scopes this picker's DOM ids when several inspectors share a page.
	const pickerId = $props.id();
	const picker = new PickerReading(
		() => ({
			ids: walkable.map((r) => r.effectiveId),
			previewId,
			onpreview,
			ontake: take,
			...(playStack ? { onenter: take } : {}),
			onopen: () => (peeking = null), // the teaser steps aside for the real thing
		}),
		pickerId,
	);
</script>

<div class="search-line">
	{#if beside}{@render beside()}{/if}
	<PickerSearch
		bind:query
		bind:element={picker.search}
		{placeholder}
		count={shown.reduce((n, s) => n + s.rows.length, 0)}
		onkeydown={picker.fromSearch}
		listId={picker.listId}
		activeId={picker.activeId}
	/>
</div>

{#if controls}{@render controls()}{/if}

<div class="jump">
	<div class="jump-rail" use:wheelSideways>
		{#each shown as section (section.key)}
			{@const got = section.rows.filter((r) => isTaken(r.effectiveId)).length}
			<button
				class="jumpbtn"
				class:here={section.key === hereKey}
				onclick={() => jumpTo(section.key)}
			>
				{section.label}{#if got}<span class="gold">&nbsp;{got}</span>{/if}
			</button>
		{/each}
	</div>
	<button class="jumpbtn all" onclick={() => (openKeys = allOpen ? [] : shown.map((s) => s.key))}>
		{$_(allOpen ? 'build.picker.collapseAll' : 'build.picker.expandAll')}
	</button>
</div>

<!-- A GRID, not a listbox: a row here carries TWO independent controls (take, and read), and an
     `option` is Children-Presentational — moving the take toggle inside one would flatten it to text
     no AT user can reach. One column, so there is no Left/Right walk to define and nothing to mirror
     in RTL. `docs/internals/ui.md` ▸ the picker contract. -->
<div
	class="rows scroll-steady"
	id={picker.listId}
	role="grid"
	aria-multiselectable="true"
	tabindex="-1"
	aria-label={$_('build.inspector.options')}
	bind:this={list}
	onkeydown={picker.fromOptions}
	onscroll={spy}
>
	{#each shown as section (section.key)}
		{@const open = isOpen(section.key)}
		{@const got = section.rows.filter((r) => isTaken(r.effectiveId)).length}
		<div class="sect-row" role="row" aria-expanded={open}>
			<div class="sect-cell" role="gridcell">
				<button
					class="sect"
					class:shut={!open}
					data-section={section.key}
					onclick={() => toggleSection(section.key)}
				>
					<Icon name={open ? 'chevron-down' : 'chevron-right'} size={12} />
					<span class="sname">{section.label}</span>
					<span class="sof">
						{#if got}<span class="gold">
								{$_('build.picker.sectionTaken', { values: { count: got } })}
							</span> ·
						{/if}{section.rows.length}
					</span>
				</button>
			</div>
		</div>
		{#if open}
			{#if section.note}
				<div role="row"><div class="subtext note" role="gridcell">{section.note}</div></div>
			{/if}
			{#each section.rows as row (row.effectiveId)}
				{@const id = row.effectiveId}
				{@const on = isTaken(id)}
				{@const quantity = playStack?.quantityOf(id) ?? 0}
				{@const name = rowName(row)}
				<div
					class="srow"
					role="row"
					aria-selected={on}
					class:is-taken={on}
					class:is-active={id === previewId}
					data-entry={id}
				>
					<!-- the cell is what `aria-activedescendant` names: NVDA drops out of forms mode when it
					     is pointed at anything else in a grid (nvaccess/nvda#16414) -->
					<div class="scell" role="gridcell" id={picker.optionId(id)}>
						{#if playStack}
							<button
								type="button"
								class="sbody take-row"
								tabindex={id === tabRowId ? 0 : -1}
								aria-label={$_(on ? 'combat.inventory.more' : 'build.picker.takeRow', {
									values: { name },
								})}
								onclick={(event) => take(id, event.currentTarget)}
							>
								<b>{name}</b>
								<span class="smeta">{pickerMeta(row, $_)}</span>
								{#if on}<span class="take-count">×{quantity}</span>{/if}<Icon name="plus" />
							</button>
							{#if on}
								<button
									type="button"
									class="icon-button take-less"
									tabindex={id === tabRowId ? 0 : -1}
									aria-label={$_('combat.inventory.fewer', { values: { name } })}
									onclick={(event) => {
										const next = event.currentTarget.previousElementSibling;
										playStack?.removeOne(id);
										if (quantity === 1 && next instanceof HTMLElement) next.focus();
									}}
								>
									<Icon name="minus" />
								</button>
							{/if}
						{:else}
							<button
								class="addbtn"
								class:on
								tabindex={id === tabRowId ? 0 : -1}
								aria-pressed={on}
								aria-label={$_(on ? 'build.picker.removeRow' : 'build.picker.takeRow', {
									values: { name },
								})}
								onclick={(event) => take(id, event.currentTarget)}
							>
								<Icon name="check" size={12} />
							</button>
							<!-- a double-click is the shortcut to the toggle beside it: the hand is already on the
						     row, and the ✓ is a small target to travel to for something you do dozens of
						     times. It commits nothing a single click does, so reading stays free. -->
							<button
								class="sbody"
								tabindex={id === tabRowId ? 0 : -1}
								onclick={(event) => event.detail < 2 && picker.read(id)}
								ondblclick={(event) => {
									take(id, event.currentTarget);
									picker.close();
								}}
								onmouseenter={() => (peeking = id)}
								onmouseleave={() => (peeking = null)}
								onfocus={() => (peeking = id)}
								onblur={() => (peeking = null)}
							>
								<b>{name}</b>
								<span class="smeta">{pickerMeta(row, $_)}</span>
							</button>
						{/if}
					</div>
				</div>
			{/each}
		{/if}
	{:else}
		<div role="row">
			<div role="gridcell">
				<p class="subtext nomatch">{$_('build.inspector.noMatch', { values: { query } })}</p>
			</div>
		</div>
	{/each}
</div>

{#if picker.reading && list && previewId && previewRow}
	<PickerCard
		picker={list}
		entryId={previewId}
		title={rowName(previewRow)}
		{detail}
		taken={taken.has(previewId)}
		ontake={() => {
			// a take lands back on the list, as the double-click does: on a phone the card covers the
			// list and the walk's Next, and a card left open over a choice already made says nothing new
			take(previewId);
			picker.close();
		}}
		onclose={picker.close}
	/>
{:else if peeking && list && peekRow}
	<PickerPeek
		picker={list}
		entryId={peeking}
		title={rowName(peekRow)}
		meta={pickerMeta(peekRow, $_)}
		text={rowText(peekRow)}
		hint={$_('build.picker.readOrTake')}
	/>
{/if}

<style>
	.search-line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		flex: none;
	}
	/* the search takes what the switch leaves, and a line of its own where that is too little to type in */
	.search-line > :global(.lsearch) {
		flex: 1 1 12rem;
	}

	/* the jump rail: opens a section and scrolls to it, and lights itself as you scroll past. Same
	   navigation as the headers, at a density that survives everything being open. */
	.jump {
		display: flex;
		gap: var(--space-1);
		flex: none;
		align-items: flex-start;
	}
	.jump-rail {
		display: flex;
		gap: var(--space-1);
		min-inline-size: 0;
		overflow-x: auto;
		padding-bottom: var(--space-0-5);
		scrollbar-width: thin;
	}
	.jumpbtn {
		all: unset;
		box-sizing: border-box;
		cursor: pointer;
		white-space: nowrap;
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-full);
		border: var(--border-thin) solid var(--color-border);
		background: var(--color-surface);
		color: var(--color-text-muted);
	}
	.jumpbtn:hover {
		border-color: var(--color-border-strong);
		color: var(--color-text);
	}
	.jumpbtn:focus-visible {
		outline: var(--focus-ring);
		outline-offset: 1px;
	}
	.jumpbtn.here {
		border-color: var(--color-accent);
		background: var(--color-accent-soft);
		color: var(--color-accent-bright);
	}
	/* beside the rail, not in it: with fourteen item categories the rail scrolls, and the one control
	   that acts on ALL of them must not be the one that scrolls out of reach */
	.jumpbtn.all {
		flex: none;
		margin-inline-start: auto;
		background: var(--color-bg);
		box-shadow: -8px 0 8px -4px var(--color-bg);
	}

	/* the ONE scroll region in the pane */
	.rows {
		display: flex;
		flex-direction: column;
		gap: var(--space-0-5);
		flex: 1;
		min-height: 0;
		overflow: auto;
		padding: var(--space-2) var(--space-0-5);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-md);
	}
	/* what the whole section shares, said once under its name */
	.note {
		margin: 0 var(--space-2) var(--space-1);
	}
	.nomatch {
		margin: var(--space-1) var(--space-2);
	}

	/* the header ROW is what sticks: the button is a grid cell inside it now, and a sticky child of a
	   non-sticky wrapper travels no further than the wrapper does */
	.sect-row {
		position: sticky;
		top: calc(-1 * var(--space-2));
		z-index: 3;
		margin: var(--space-1-5) 0 var(--space-0-5);
	}
	.sect-row:first-child {
		margin-top: 0;
	}
	.sect {
		all: unset;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		width: 100%;
		padding: var(--space-1-5) var(--space-2-5);
		border-radius: var(--radius);
		cursor: pointer;
		background: var(--color-bg);
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.sect:hover {
		background: var(--color-surface-2);
	}
	.sect:focus-visible {
		outline: var(--focus-ring);
		outline-offset: -2px;
	}
	.sname {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-sm);
		color: var(--color-text);
	}
	.sect.shut .sname {
		color: var(--color-text-muted);
	}
	.sof {
		margin-inline-start: auto;
		font-size: var(--font-size-micro);
	}
	/* a row is TWO controls: the state toggle on the left, the body that reads. The wrapper carries
	   the state so both halves are inside the same lit box. */
	.srow {
		margin: 0 var(--space-1-5);
		border: var(--border-thin) solid transparent;
		border-radius: var(--radius);
	}
	/* the state fills are `.is-active` / `.is-taken` in build.css; hover borrows the active look
	   because pointing at a row and reading it are the same intent a moment apart */
	.srow:hover {
		border-color: var(--color-border-strong);
		background: var(--color-surface-2);
	}
	/* one cell per row (the grid is one column), so the cell is where the row's two controls sit side
	   by side — the layout the row itself carried while it was a plain box */
	.scell {
		display: flex;
		align-items: stretch;
		gap: var(--space-1);
	}
	/* the control itself is `.addbtn` in build.css — shared with the feat pane's ASI row, which asks
	   the same question. Where it sits in THIS row is what stays here. */
	.srow .addbtn {
		margin-inline-start: var(--space-1-5);
	}
	.sbody {
		all: unset;
		box-sizing: border-box;
		cursor: pointer;
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		padding: var(--space-1-5) var(--space-2-5) var(--space-1-5) var(--space-0-5);
		border-radius: var(--radius);
		/* `all: unset` puts text selection back, and the row's second click is a double-click that
		   takes the spell — highlighting its name on the way is not what that gesture meant */
		user-select: none;
	}
	.sbody:focus-visible {
		outline: var(--focus-ring);
		outline-offset: -2px;
	}
	.sbody.take-row {
		align-items: center;
		min-block-size: var(--space-6);
		padding-inline: var(--space-2);
	}
	.take-count {
		color: var(--color-resource);
	}
	.take-less {
		min-inline-size: var(--space-6);
		min-block-size: var(--space-6);
	}
	.sbody b {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-sm);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.smeta {
		flex: 1;
		text-align: end;
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
