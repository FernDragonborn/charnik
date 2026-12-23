<script lang="ts">
	import { contextAct } from '#lib/actions/contextAct.ts';
	import { articleHref } from '#lib/combat/row-menu.ts';
	// Features panel body: what this character HAS, to read. Class features by the level they were
	// gained at, then species traits, background and feats — separate sections, never one blob
	// (plan.md ▸ Character sheet fields).
	//
	// It reads `characterFeatures`, NOT the sheet's effect list: the gather keeps only rows carrying
	// effect tokens, so a feature made purely of prose — which is most of them — never reaches it.
	//
	// Each row is a native <details>: the player expands the one they are looking up and the rest stay
	// out of the way. Native because it is already everything this needs — keyboard-operable, Enter
	// takes, no state to hold — and a scripted accordion would only re-implement it worse.
	//
	// PINNED features lift into a group of their own above the sections, the way a pinned spell does,
	// and do not repeat below — a row in two places is two answers to where it is. Everything else
	// keeps its section, because a section IS the grouping; what a player may now override is the
	// order INSIDE one.
	//
	// The list opens FOLDED to its first rows, since a high-level sheet's features run for screens. It
	// is cut by rows and not by height, so the text of an opened row is never cut; the next row shows
	// through a fade, and a press there opens the rest.
	import { tick } from 'svelte';
	import { REVEAL_ROW } from '#lib/combat/reveal-row.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { combat } from '../../combat-view-model.svelte';
	import { localizedName } from '#lib/content/detail.ts';
	import { describedProse } from '#lib/content/overrides.svelte.ts';
	import { localizedProse } from '#lib/content/prose.ts';
	import ArticleProse from '#lib/components/ArticleProse.svelte';
	import OwnWords from '#lib/components/OwnWords.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import RowGrip from '../RowGrip.svelte';
	import { dndzone } from 'svelte-dnd-action';
	import { dragMotion, touchHoldMs, NO_LIBRARY_TAB_STOPS } from '#lib/actions/dragMotion.ts';
	import { ROW_PANEL } from '#lib/combat/row-order.ts';
	import {
		FEATURE_SECTION,
		featureKey,
		type CharacterFeature,
		type FeatureSection,
	} from '#lib/character/features.ts';

	/** The pinned group's key — not a FeatureSection, because it is not a source, it is a choice. */
	let {
		layoutControls = true,
		only,
	}: {
		layoutControls?: boolean;
		/** Mine's features, in Mine's order: those rows alone, with no sections around them. */
		only?: readonly string[];
	} = $props();
	const PINNED = 'pinned';

	// reading order: what a player looks up most often first
	const ORDER: FeatureSection[] = [
		FEATURE_SECTION.classFeatures,
		FEATURE_SECTION.speciesTraits,
		FEATURE_SECTION.background,
		FEATURE_SECTION.feats,
	];
	const features = $derived(combat.featureView.visible);
	/** What a row would be called by inside its group: the class that granted it, or the section it
	 *  came from when no class did. */
	const qualifierOf = (f: CharacterFeature) => f.className ?? $_(`combat.features.${f.section}`);
	const idOf = featureKey;
	// an option taken once per answer says which: "Agonizing Blast · Chill Touch"
	const nameOf = (f: CharacterFeature) =>
		f.answer
			? `${localizedName(f.row, app.activeLocale)} · ${localizedName(f.answer, app.activeLocale)}`
			: localizedName(f.row, app.activeLocale);
	/** Which feature's rewrite editor is open, by row. Keyed rather than a single flag: the panel is a
	 *  list of independent <details>, and a player may have more than one expanded. Bound through a
	 *  getter/setter pair, since a key that has never been written reads `undefined` and `bind:` will
	 *  not hand that to a prop with a fallback. */
	const rewriting = $state<Record<string, boolean>>({});
	/** The pinned group first, then the sections with their pinned members removed. One saved order
	 *  serves them all: `ordered` sorts each group's own members by it, and a group a player has never
	 *  dragged keeps the reading order it was gathered in. */
	const sectioned = $derived(
		[
			{ key: PINNED, items: features.filter((f) => combat.featureView.isPinned(idOf(f))) },
			...ORDER.map((key) => ({
				key,
				items: features.filter(
					(f: CharacterFeature) => f.section === key && !combat.featureView.isPinned(idOf(f)),
				),
			})),
		]
			.map((g) => {
				const items = combat.layout.ordered(ROW_PANEL.features, g.items, idOf);
				// A qualifier earns its place only once a group MIXES them. A single-class sheet's class
				// section answers "Warlock" on every row and says nothing; the pinned group, which is the
				// one place a class feature sits beside a feat, answers differently and says plenty.
				return { key: g.key, items, mixed: new Set(items.map(qualifierOf)).size > 1 };
			})
			.filter((g) => g.items.length),
	);
	const groups = $derived(
		only
			? [
					{
						key: PINNED,
						items: only.flatMap((id) => features.find((f) => idOf(f) === id) ?? []),
						mixed: true,
					},
				]
			: sectioned,
	);

	/** How many rows a folded list shows, and how many more it must hide to be worth folding. */
	const FOLDED_ROWS = 8;
	const WORTH_FOLDING = 3;
	const total = $derived(groups.reduce((sum, g) => sum + g.items.length, 0));
	/** Every pinned row stays in sight, however many there are. */
	const shownWhenFolded = $derived(
		Math.max(FOLDED_ROWS, groups.find((g) => g.key === PINNED)?.items.length ?? 0),
	);
	const foldable = $derived(!only && total >= shownWhenFolded + WORTH_FOLDING);
	const folded = $derived(foldable && !combat.featureView.unfolded);
	/** Where each group's first row stands in the whole list. */
	const startOf = $derived(
		new Map(
			groups.map((g, at) => [
				g.key,
				groups.slice(0, at).reduce((sum, before) => sum + before.items.length, 0),
			]),
		),
	);
	const positionOf = (key: string, at: number) => (startOf.get(key) ?? 0) + at;
	let list = $state<HTMLElement | null>(null);
	let foldPress = $state<HTMLElement | null>(null);

	async function toggleFold() {
		const opening = folded;
		combat.featureView.setUnfolded(opening);
		await tick();
		// reading goes on from the first row that was hidden; folding keeps the press in sight
		if (opening)
			list
				?.querySelectorAll<HTMLElement>('summary')
				[shownWhenFolded]?.focus({ preventScroll: true });
		else foldPress?.scrollIntoView({ block: 'nearest' });
	}
	/** The search opens a feature by its row, and the row may be under the fold. */
	$effect(() => {
		const reveal = () => combat.featureView.setUnfolded(true);
		list?.addEventListener(REVEAL_ROW, reveal);
		return () => list?.removeEventListener(REVEAL_ROW, reveal);
	});

	/** A drag rewrites ONE group; the saved order is the flat concatenation of every group after it,
	 *  so one array keeps serving all of them. */
	function reorder(groupKey: string, ids: string[]) {
		combat.layout.setRowOrder(
			ROW_PANEL.features,
			groups.flatMap((g) => (g.key === groupKey ? ids : g.items.map(idOf))),
		);
	}
	/** The row being dragged, per group — the item carries its feature, so the shadow row renders. */
	let dragging = $state<{ key: string; items: { id: string; f: CharacterFeature }[] } | null>(null);
	const itemsFor = (g: { key: string; items: CharacterFeature[] }) =>
		dragging?.key === g.key ? dragging.items : g.items.map((f) => ({ id: idOf(f), f }));
</script>

<div class="feature-list" bind:this={list}>
	{#each groups as group (group.key)}
		{#if !only}<div
				class="feature-section eyebrow"
				class:under-fold={folded && positionOf(group.key, 0) >= shownWhenFolded}
			>
				{$_(`combat.features.${group.key}`)}
			</div>{/if}
		<div
			class="dnd-rows"
			use:dragMotion={layoutControls}
			use:dndzone={{
				dragDisabled: !layoutControls || !!only,
				items: itemsFor(group),
				// one dnd type PER GROUP, so a row cannot be dropped into a section it does not belong to. A
				// shared type let it: the target zone accepted the row, the next derive put it back where its
				// section says it lives, and the library — no longer owning that element — never lifted the
				// `visibility: hidden` it drags with, leaving the feature invisible until a reload.
				type: `feature-row-${group.key}`,
				// on a finger a drag is TAKEN, not started: hold still and the row becomes yours to move.
				// The wait is shown by `dragMotion`'s ring and must stay its two halves added up.
				delayTouchStart: touchHoldMs(),
				flipDurationMs: 150,
				dropTargetStyle: {},
				...NO_LIBRARY_TAB_STOPS,
				morphDisabled: true,
			}}
			onconsider={(e) => (dragging = { key: group.key, items: e.detail.items })}
			onfinalize={(e) => {
				dragging = null;
				reorder(
					group.key,
					e.detail.items.map((i) => i.id),
				);
			}}
		>
			{#each itemsFor(group) as item, at (item.id)}
				{@const position = positionOf(group.key, at)}
				{@const f = item.f}
				{@const prose = describedProse(f.row, app.activeLocale)}
				{@const id = idOf(f)}
				<div
					class="row-wrap"
					class:peek={folded && position === shownWhenFolded}
					class:under-fold={folded && position > shownWhenFolded}
					inert={folded && position >= shownWhenFolded}
					data-ref={f.row.effectiveId}
					use:contextAct={{
						touch: !layoutControls,
						open: (e) =>
							combat.menus.openRowMenu(
								{
									title: nameOf(f),
									pin: {
										on: combat.featureView.isPinned(id),
										toggle: () => combat.featureView.togglePinned(id),
									},
									compendium: articleHref(f.row.effectiveId),
									words: { rowId: id, original: localizedProse(f.row, 'text', app.activeLocale) },
								},
								e,
							),
					}}
				>
					<details class="feature-item">
						<!-- the same row a panel uses everywhere else (`.combat-row` in components.css): name on
					     the left, its figures on the right. A feature carries no second line, so the grid's
					     lower cells simply stay empty rather than the row growing its own look. -->
						<summary class="combat-row">
							<!-- INSIDE the summary, unlike every other panel's: this row opens, and a handle
						     anchored to the whole <details> would run the height of the expanded prose. The
						     pin beside it already sets the precedent that a summary hosts real controls. -->
							{#if layoutControls}
								<RowGrip
									panel={ROW_PANEL.features}
									{id}
									name={nameOf(f)}
									onmove={(by) =>
										combat.layout.moveRow(ROW_PANEL.features, group.items.map(idOf), id, by)}
								/>
							{/if}
							<span class="row-name">{nameOf(f)}</span>
							<span class="feature-meta">
								<!-- what tells this row apart inside its group, and the class level it arrived at. A
							     trait or a feat has no level and shows none. -->
								{#if group.mixed}<span class="combat-row-marker">{qualifierOf(f)}</span>{/if}
								{#if f.at !== undefined}<span class="combat-row-hint">{f.at}</span>{/if}
								<!-- the pin is a real button beside the name, not inside the summary's click: a
							     control nested in a control is what cost the keyboard its walk before. A pinned
							     feature keeps its star outside Arrange, as a pinned spell does (P23). -->
								{#if layoutControls || combat.featureView.isPinned(id)}
									<button
										class="feature-pin"
										class:on={combat.featureView.isPinned(id)}
										aria-pressed={combat.featureView.isPinned(id)}
										use:provenance={$_(
											combat.featureView.isPinned(id)
												? 'combat.features.unpin'
												: 'combat.features.pin',
										)}
										aria-label={$_(
											combat.featureView.isPinned(id)
												? 'combat.features.unpin'
												: 'combat.features.pin',
										)}
										onclick={(e) => {
											e.preventDefault();
											combat.featureView.togglePinned(id);
										}}
									>
										<Icon
											name="star"
											size={12}
											{...combat.featureView.isPinned(id) ? { fill: 'currentColor' } : {}}
										/>
									</button>
								{/if}
							</span>
						</summary>
						<!-- ArticleProse, not a plain <p>: a feature's text is Markdown in user-owned CSV, and
			     printing it stripped collapsed every blank line into one wall of a paragraph. The
			     EffectsPanel's ⓘ already reuses it for the same reason (UBUG-7). -->
						<!-- the same rewrite control the compendium article carries, and BEFORE the prose so its
			     floated pencil lands at the text's top-right. This is where a feature is actually READ
			     — mid-session, on the panel — so a table's own wording has to be reachable from here
			     and not only from the browsing view. `original` is the SHIPPED prose, never `prose`:
			     that one is already the override. -->
						<div class="feature-prose">
							<OwnWords
								rowId={id}
								original={localizedProse(f.row, 'text', app.activeLocale)}
								bind:rewriting={() => rewriting[id] ?? false, (open) => (rewriting[id] = open)}
							/>
							{#if !rewriting[id]}
								{#if prose}<ArticleProse bodyMarkdown={prose} />{:else}<p class="feature-none">
										{$_('combat.features.noText')}
									</p>{/if}
							{/if}
						</div>
					</details>
				</div>
			{/each}
		</div>
	{:else}
		<p class="feature-empty">{$_('combat.features.empty')}</p>
	{/each}
</div>
{#if foldable}
	<button
		class="fold-press"
		class:over-peek={folded}
		aria-expanded={!folded}
		bind:this={foldPress}
		onclick={toggleFold}
	>
		<span class="fold-word">
			{folded
				? $_('combat.features.showAll', { values: { count: total } })
				: $_('combat.features.fold')}
			<Icon name={folded ? 'chevron-down' : 'chevron-up'} size={14} />
		</span>
	</button>
{/if}

<style>
	.under-fold {
		display: none;
	}
	.peek {
		mask-image: linear-gradient(to bottom, black, transparent 90%);
	}
	/* folded, the press lies over the fading row as well: the fade itself is what opens the list */
	.fold-press {
		position: relative;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		width: 100%;
		min-height: var(--size-touch);
		padding: 0 0 var(--space-1);
		border: 0;
		background: none;
		color: var(--color-text-muted);
		font: inherit;
		font-size: var(--font-size-xs);
		cursor: pointer;
	}
	.fold-press.over-peek {
		margin-top: calc(-1 * var(--space-6));
	}
	.fold-press:hover {
		color: var(--color-text);
	}
	.fold-word {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
	}
	.feature-section {
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
		padding: var(--space-2) 0 var(--space-1);
	}
	.feature-section:not(:first-child) {
		border-top: var(--border-thin) solid var(--color-border);
		margin-top: var(--space-1);
	}
	/* the grip sits BESIDE the row, never inside it (RowGrip's own comment) */
	.row-wrap {
		align-items: flex-start;
	}
	.row-wrap > .feature-item {
		flex: 1;
		min-width: 0;
	}
	/* quiet until the row is under the pointer, loud once a feature IS pinned — a star at full
	   strength on every row is a column of stars */
	.feature-pin {
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--color-text-muted);
		cursor: pointer;
		opacity: 0;
	}
	.feature-item:hover .feature-pin,
	.feature-pin:focus-visible,
	.feature-pin.on {
		opacity: 1;
	}
	.feature-pin.on {
		color: var(--color-resource);
	}
	/* the box, the padding, the hover fill and the name are `.combat-row`'s — only what a <summary>
	   needs on top of it lives here. `width` because that shared rule is written for a flex item and
	   a summary is a block: unchecked it would hang 10px past the row it sits in. */
	.feature-item summary {
		position: relative;
		align-items: baseline;
		width: auto;
		list-style: none;
		/* its own margin already carries it over the card's padding, so the handle has nothing to
		   clear — unlike a `.combat-row`, which is measured from a wrapper that does not move */
		--row-bleed: 0px;
	}
	/* the disclosure triangle is Safari's own and sits outside the row; the row's own layout already
	   says what is expandable */
	.feature-item summary::-webkit-details-marker {
		display: none;
	}
	/* the row's right-hand cell: which class granted the feature, at what level, and the pin */
	.feature-meta {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
	}
	.feature-prose {
		/* the summary's own bleed already puts its text column further left, so a full step of indent
		   here reads as a different list; half a step keeps the prose subordinate without detaching it */
		padding: 0 var(--space-2) var(--space-2) var(--space-1);
		font-size: var(--font-size-xs);
		line-height: 1.55;
		color: var(--color-text-muted);
	}
	/* ArticleProse's .body trails a bottom margin on its last block, which doubles the padding here */
	.feature-prose :global(.body > :last-child),
	.feature-none {
		margin-bottom: 0;
	}
	.feature-none {
		margin-top: 0;
	}
	.feature-empty {
		margin: 0;
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
</style>
