<script lang="ts">
	import { focusBack, inputModality } from '#lib/stores/input-modality.svelte.ts';
	// Adding an item from PLAY. The item itself is build data, so this writes through to
	// `build.inventory` exactly as the builder's equipment pane does — what differs is only when you
	// reach for it: you looted something mid-session and the builder is a screen away.
	//
	// It is the SAME picker the builder mounts: sections by category, take in the list, read in the
	// card beside it. A second, smaller item search here would be a different contract for the same
	// act, and the row you are looking for would sort differently in the two.
	//
	// The desktop keeps the picker beside the inventory. The phone opens the same picker in a drawer.
	// The picker's shared pieces — the round ✓ that takes a row, its scrollbars — are styled in the
	// builder's stylesheet, under the builder's scope. Mounting the picker outside the builder means
	// bringing both: the stylesheet, and the scope on the surface the picker sits in.
	import '#lib/styles/build.css';
	import { onMount } from 'svelte';
	import { _ } from '#lib/i18n/index.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { parseInstanceRowId } from '#lib/content/item-instance.ts';
	import { anchored } from '#lib/actions/anchored.ts';
	import { dismissOnEscape } from '#lib/actions/dismissOnEscape.ts';
	import { phoneDrawer } from '#lib/actions/phoneDrawer.ts';
	import SectionedPicker from '../../build/blocks/SectionedPicker.svelte';
	import RarityRange from '../../build/blocks/RarityRange.svelte';
	import { WHOLE_BAND, itemSectionsWithin } from '../../build/rarity';
	import { rowDetail, rowName } from '../../build/rows';
	import { isRowActive } from '#lib/content/sources.svelte.ts';
	import { combat } from '../combat-view-model.svelte';
	import { INSTANCE_SECTION, InstancePicking } from '../../build/item-instance-picking.svelte';
	import ItemInstanceAsk from '../../build/blocks/ItemInstanceAsk.svelte';

	let {
		anchor,
		onclose,
		phone = false,
	}: { anchor: HTMLElement; onclose: () => void; phone?: boolean } = $props();

	/** The picker's own floating parts, which live in the body: a press on the card's Take is a
	 *  press inside this surface. */
	const PICKER_PARTS = '.picker-card, .picker-peek, .instance-ask';

	let surface = $state<HTMLDivElement>();
	let query = $state('');
	let previewId = $state<string | null>(null);
	let from = $state(WHOLE_BAND.from);
	let to = $state(WHOLE_BAND.to);

	// a keyboard starts in the search field, and goes back to the control when this closes; a finger
	// starts on the list — the phone's own keyboard, raised unasked, would cover it
	onMount(() => {
		if (inputModality.byFinger) surface?.closest<HTMLElement>('[role=dialog]')?.focus();
		else surface?.querySelector('input')?.focus();
		return () => focusBack(anchor);
	});

	const inv = $derived(combat.inventory);
	/** The same pool the builder offers: this character's edition, enabled sources only. A row the
	 *  character already carries stays listed — the picker marks it taken rather than hiding it. */
	const items = $derived(
		combat.graph && combat.character
			? [...combat.graph.list('item', { system: combat.character.system })]
					.filter((r) => isRowActive(r))
					.sort((a, b) => rowName(a).localeCompare(rowName(b)))
			: [],
	);
	const picking = new InstancePicking({
		scope: () => combat.inventory.instanceScope,
		// On the phone, the minus control handles removal one at a time. A template may have
		// carried variants even when it has no stack matching the picker row's exact answers.
		carried: () => (phone ? [] : combat.inventory.rows.map((r) => r.entry.item)),
		add: (ref) => combat.inventory.add(ref),
		addInstance: (ref, answers) => combat.inventory.addInstance(ref, answers),
		putBack: (ref) => combat.inventory.putBack(ref),
	});
	const sections = $derived(
		picking.withInstances(
			query,
			{ tiered: $_('build.inventory.tiered'), found: $_('build.inventory.instances') },
			itemSectionsWithin(items, combat.graph, { from, to }),
		),
	);
	const detail = $derived(
		rowDetail(previewId ? combat.graph?.get(picking.rowIdOf(previewId)) : undefined, 'item'),
	);
	const carried = $derived(inv.rows.map((r) => r.entry.item));
	const stacksFor = (id: string) => {
		const instance = parseInstanceRowId(id);
		return inv.rows.filter(
			({ entry }) =>
				entry.item === (instance?.ref ?? id) &&
				entry.base === instance?.answers.base &&
				entry.bonus === instance?.answers.bonus &&
				entry.choice === instance?.answers.choice,
		);
	};
	const quantityOf = (id: string) => stacksFor(id).reduce((count, row) => count + row.entry.qty, 0);
	const addOne = (id: string, control: HTMLElement) => {
		const row = stacksFor(id)[0];
		if (row) inv.bump(row.entry.iid, 1);
		else picking.take(id, control);
	};
	const removeOne = (id: string) => {
		const row = stacksFor(id).at(-1);
		if (!row) return;
		if (row.entry.qty > 1) inv.bump(row.entry.iid, -1);
		else inv.remove(row.entry.iid);
	};
	const playStack = { quantityOf, removeOne };
</script>

<div
	class="add-item-popover build-page"
	role="dialog"
	aria-labelledby="add-item-title"
	tabindex="-1"
	use:anchored={{ anchor, onclose, companions: PICKER_PARTS, docked: phone }}
	use:phoneDrawer={phone ? onclose : null}
	use:dismissOnEscape={onclose}
>
	<header class="head">
		<h2 id="add-item-title">{$_('combat.inventory.addItem')}</h2>
		<button class="close" onclick={onclose} aria-label={$_('app.close')}>
			<Icon name="x" size={15} />
		</button>
	</header>
	{@render picker()}
</div>

{#snippet picker()}
	<div class="picker build-page" class:phone-picker={phone} bind:this={surface}>
		<SectionedPicker
			{sections}
			bind:query
			{previewId}
			takenIds={carried}
			onpreview={(id) => (previewId = id)}
			ontake={phone ? addOne : picking.take}
			{...phone ? { playStack } : {}}
			{detail}
			initiallyOpen={[INSTANCE_SECTION]}
			placeholder={$_('build.inventory.search')}
		>
			{#snippet controls()}
				<RarityRange bind:from bind:to />
			{/snippet}
		</SectionedPicker>
	</div>
	<!-- floated into the body, past the drawer's transform; a press on it is a companion's, not one
	     outside that closes the popover -->
	{#if picking.asking}
		<ItemInstanceAsk ask={picking.asking} onanswer={picking.answer} oncancel={picking.cancel} />
	{/if}
{/snippet}

<style>
	/* the phone's drawer wears the house drawer's shape (`components.css`) instead */
	.add-item-popover:not(:global(.phone-drawer)) {
		position: fixed;
		z-index: 61;
		display: flex;
		flex-direction: column;
		/* a name and one short fact per row: wider than this and the two drift to opposite edges with
		   nothing between them. The card a row opens for reading sits beside the popover, not in it. */
		width: min(30rem, calc(100vw - 2 * var(--space-4)));
		/* the picker is a list that scrolls itself; the popover gives it a height to do that inside
		   rather than growing past the viewport on a pack with a few hundred items */
		height: min(32.5rem, 62vh);
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-lg);
		box-shadow: var(--shadow-2);
		overflow: hidden;
		/* a list scrolled to its end must not start scrolling the sheet under it */
		overscroll-behavior: contain;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: var(--space-3) var(--space-4);
		border-bottom: var(--border-thin) solid var(--color-border);
	}
	.head h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: var(--font-size-h5);
	}
	.close {
		display: grid;
		place-items: center;
		width: var(--space-6);
		height: var(--space-6);
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--color-text-muted);
		cursor: pointer;
	}
	.close:hover {
		background: var(--color-surface-2);
		color: var(--color-text);
	}
	.picker {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		flex: 1;
		min-height: 0;
		padding: var(--space-3) var(--space-4) var(--space-4);
	}
	.phone-picker {
		block-size: 70dvh;
		padding-inline: 0;
	}
	.add-item-popover:global(.phone-drawer) > .head {
		padding-inline: 0;
	}
</style>
