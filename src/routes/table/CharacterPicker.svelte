<script lang="ts">
	import { focusBack } from '#lib/stores/input-modality.svelte.ts';
	// One field that names a character and opens a list to type in: the way to pick one out of
	// twenty without a switch that only scales to two. ↑/↓ move, Enter picks, Escape closes.
	import Icon from '#lib/components/Icon.svelte';
	import { spendDismissingPress } from '#lib/actions/spendDismissingPress.ts';
	import { foldForSearch } from '#lib/util/search-fold.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { takeFocus } from '#lib/actions/takeFocus.ts';
	import type { RosterEntry } from '#lib/character/repository.ts';
	import { initialsOf } from '#lib/character/initials.ts';

	let {
		value = $bindable(),
		options,
		label,
	}: {
		value: string;
		/** In the order the list shows them. */
		options: RosterEntry[];
		label: string;
	} = $props();

	let open = $state(false);
	let query = $state('');
	let cursor = $state(0);
	let trigger = $state<HTMLButtonElement>();
	const listId = $props.id();

	const chosen = $derived(options.find((o) => o.id === value));
	const shown = $derived.by(() => {
		const q = foldForSearch(query.trim());
		return q ? options.filter((o) => foldForSearch(`${o.name} ${o.classes}`).includes(q)) : options;
	});

	function show() {
		open = true;
		query = '';
		cursor = Math.max(
			0,
			shown.findIndex((o) => o.id === value),
		);
	}
	/** Closing gives the focus back to the field, not to the page the list vanished from. */
	function close() {
		open = false;
		focusBack(trigger);
	}
	function pick(id: string) {
		value = id;
		close();
	}
	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') cursor = Math.min(cursor + 1, shown.length - 1);
		else if (e.key === 'ArrowUp') cursor = Math.max(cursor - 1, 0);
		else if (e.key === 'Enter') {
			const at = shown[cursor];
			if (at) pick(at.id);
		} else if (e.key === 'Escape') close();
		else return;
		e.preventDefault();
		e.stopPropagation();
	}
	function root(node: HTMLElement) {
		const onDown = (e: PointerEvent) => {
			if (!open || node.contains(e.target as Node)) return;
			spendDismissingPress(e);
			open = false;
		};
		document.addEventListener('pointerdown', onDown, true);
		return { destroy: () => document.removeEventListener('pointerdown', onDown, true) };
	}
</script>

<div class="character-picker" use:root>
	<button
		type="button"
		class="picker-trigger"
		bind:this={trigger}
		aria-haspopup="listbox"
		aria-expanded={open}
		aria-label={`${label}: ${chosen?.name ?? $_('table.join.nobody')}`}
		onclick={() => (open ? (open = false) : show())}
	>
		<span class="picker-face" aria-hidden="true">{initialsOf(chosen?.name ?? '')}</span>
		<b>{chosen?.name ?? $_('table.join.nobody')}</b>
		<small>{chosen?.classes ?? ''}</small>
		<Icon name="chevron-down" size={14} />
	</button>
	{#if open}
		<div class="picker-menu">
			<input
				class="picker-search"
				use:takeFocus
				role="combobox"
				aria-controls={listId}
				aria-expanded="true"
				aria-activedescendant={shown[cursor] ? `${listId}-${cursor}` : undefined}
				aria-label={$_('table.join.searchCharacters')}
				placeholder={$_('table.join.searchCharacters')}
				bind:value={query}
				oninput={() => (cursor = 0)}
				{onkeydown}
			/>
			<ul id={listId} role="listbox" aria-label={label}>
				{#each shown as o, i (o.id)}
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<li
						id={`${listId}-${i}`}
						role="option"
						aria-selected={o.id === value}
						class="picker-row"
						class:is-cursor={i === cursor}
						onpointerdown={(e) => e.preventDefault()}
						onclick={() => pick(o.id)}
					>
						<span class="picker-face" aria-hidden="true">{initialsOf(o.name)}</span>
						<b>{o.name}</b>
						<small>{o.classes}</small>
					</li>
				{:else}
					<li class="picker-none muted">{$_('table.join.noMatch')}</li>
				{/each}
			</ul>
		</div>
	{/if}
</div>

<style>
	.character-picker {
		position: relative;
	}
	.picker-trigger,
	.picker-row {
		display: grid;
		grid-template-columns: auto auto minmax(0, 1fr) auto;
		align-items: center;
		gap: var(--space-2);
		text-align: start;
		color: var(--color-text);
	}
	.picker-trigger {
		width: 100%;
		min-width: 0;
		padding: var(--space-1-5) var(--space-3);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-md);
		background: var(--color-bg);
		font: inherit;
		cursor: pointer;
	}
	.picker-trigger small,
	.picker-row small {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--color-text-muted);
		font-size: var(--font-size-xs);
	}
	.picker-face {
		display: grid;
		place-items: center;
		width: var(--size-7);
		height: var(--size-7);
		border-radius: var(--radius-sm);
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border);
		font-size: var(--font-size-micro);
		font-weight: 700;
		color: var(--color-text-muted);
	}
	.picker-menu {
		position: absolute;
		z-index: 40;
		top: calc(100% + var(--space-1));
		inset-inline-start: 0;
		width: max(100%, 22rem);
		max-width: 90vw;
		display: grid;
		gap: var(--space-1);
		padding: var(--space-1-5);
		border-radius: var(--radius-lg);
		border: var(--border-thin) solid var(--color-border-strong);
		background: var(--color-surface);
		box-shadow: var(--shadow-2);
	}
	.picker-search {
		padding: var(--space-2) var(--space-2-5);
		border-radius: var(--radius-md);
		border: var(--border-thin) solid var(--color-border);
		background: var(--color-bg);
		color: var(--color-text);
		font-size: var(--font-size-sm);
	}
	ul {
		display: grid;
		max-height: 18rem;
		overflow: auto;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.picker-row {
		grid-template-columns: auto auto minmax(0, 1fr);
		padding: var(--space-1-5) var(--space-2);
		border-radius: var(--radius-md);
		font-size: var(--font-size-sm);
		cursor: pointer;
	}
	.picker-row:hover,
	.picker-row.is-cursor {
		background: var(--color-surface-2);
	}
	.picker-row[aria-selected='true'] {
		background: var(--color-accent-soft);
	}
	.picker-none {
		padding: var(--space-1-5) var(--space-2);
		font-size: var(--font-size-sm);
	}
</style>
