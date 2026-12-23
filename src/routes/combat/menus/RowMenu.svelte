<script lang="ts">
	// A row's own menu (internals/ui.md ▸ Accessibility): what its number is made of, the roll's swing,
	// its pin, its article, its own acts — only what this row has.
	import { _ } from '#lib/i18n/index.ts';
	import Icon from '#lib/components/Icon.svelte';
	import DiceIcon from '#lib/components/DiceIcon.svelte';
	import OwnWords from '#lib/components/OwnWords.svelte';
	import { ROLL_SWING, type RowMenuSpec } from '#lib/combat/row-menu.ts';
	import { detectPlatform, Platform } from '#lib/storage/platform.ts';
	import MenuHeading from './MenuHeading.svelte';
	import { combat } from '../combat-view-model.svelte';

	let { rowMenu, closeToTrigger }: { rowMenu: RowMenuSpec; closeToTrigger: () => void } = $props();

	const desktop = detectPlatform() === Platform.Desktop;
</script>

<MenuHeading onclose={closeToTrigger}>{rowMenu.title}</MenuHeading>
{#if rowMenu.why}<p class="row-why">{rowMenu.why}</p>{/if}
{#if rowMenu.roll}
	{@const rollIt = rowMenu.roll}
	<div class="row-swing" role="group" aria-label={$_('combat.rowMenu.swing')}>
		<button
			class="pill-btn"
			onclick={(event) => {
				closeToTrigger();
				rollIt(ROLL_SWING.disadvantage, event);
			}}
		>
			<Icon name="chevron-down" size={13} />
			{$_('combat.rowMenu.disadvantage')}
		</button>
		<button
			class="pill-btn accent"
			onclick={(event) => {
				closeToTrigger();
				rollIt(ROLL_SWING.straight, event);
			}}
		>
			{$_('combat.rowMenu.roll')}
		</button>
		<button
			class="pill-btn"
			onclick={(event) => {
				closeToTrigger();
				rollIt(ROLL_SWING.advantage, event);
			}}
		>
			<Icon name="chevron-up" size={13} />
			{$_('combat.rowMenu.advantage')}
		</button>
	</div>
{/if}
{#if rowMenu.opensInTray}
	<!-- the menu does what the shortcut does, ON the row's own control: the tray it opens is
	     that control's tray, anchored under it, with nothing re-plumbed per row kind -->
	<button
		class="menu-row"
		onclick={() => {
			const row = combat.overlay?.anchor;
			closeToTrigger();
			if (row) combat.menus.openRowTray(row);
		}}
	>
		<DiceIcon />
		{$_('combat.rowMenu.openInTray')}<kbd class="menu-shortcut">
			{desktop ? 'Ctrl+D' : $_('combat.rowMenu.trayShortcut')}
		</kbd>
	</button>
{/if}
{#if rowMenu.pin}
	{@const pin = rowMenu.pin}
	<button
		class="menu-row"
		aria-pressed={pin.on}
		onclick={() => {
			closeToTrigger();
			pin.toggle();
		}}
	>
		<Icon name="star" size={13} fill={pin.on ? 'currentColor' : 'none'} />
		{$_(pin.on ? 'combat.rowMenu.unpin' : 'combat.rowMenu.pin')}
		{#if desktop}<kbd class="menu-shortcut">Ctrl+E</kbd>{/if}
	</button>
{/if}
{#if rowMenu.compendium}
	<a class="menu-row" href={rowMenu.compendium} onclick={() => (combat.overlay = null)}>
		<Icon name="book-open" size={13} />
		{$_('combat.rowMenu.compendium')}
	</a>
{/if}
{#if rowMenu.words}
	{#key rowMenu.words.rowId}
		<OwnWords {...rowMenu.words} inMenu />
	{/key}
{/if}
{#each rowMenu.acts ?? [] as act (act.label)}
	<button
		class="menu-row"
		class:is-gone={act.gone}
		onclick={(event) => {
			closeToTrigger();
			act.run(event);
		}}
	>
		{act.label}
	</button>
{/each}

<style>
	.row-why {
		margin: 0;
		padding: var(--space-1-5) var(--space-3);
		white-space: pre-line;
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.row-swing {
		display: flex;
		gap: var(--space-1-5);
		padding: var(--space-1-5) var(--space-3);
	}
	.menu-row.is-gone {
		color: var(--color-danger);
	}
	/* a shortcut beside the act it stands for, at the row's far end */
	.menu-shortcut {
		margin-inline-start: auto;
		padding: 0 var(--space-1);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-sm);
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
	}
</style>
