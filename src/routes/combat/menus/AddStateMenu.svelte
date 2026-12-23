<script lang="ts">
	// Every condition and effect that can be put on the character, behind one search box.
	import { _ } from '#lib/i18n/index.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { provenance } from '#lib/actions/provenance.ts';
	import { foldForSearch } from '#lib/util/search-fold.ts';
	import { walkOptions } from '#lib/util/option-walk.ts';
	import { combat } from '../combat-view-model.svelte';

	/** The add-state menu's own filter. The catalog is user-extendable content AND now holds the
	 *  conditions too, so the box beside it is the only way the list stays navigable at size. */
	let stateQuery = $state('');
	const matchingStates = $derived.by(() => {
		const q = foldForSearch(stateQuery.trim());
		return q
			? combat.effects.stateCatalog.filter((p) => foldForSearch(p.label).includes(q))
			: combat.effects.stateCatalog;
	});
	/** The state the arrows stand on, walked from the search box; Enter is its click (ui.md §5). */
	let stateHighlight = $state<string | null>(null);
	const stateKey = (p: (typeof matchingStates)[number]) => p.conditionId ?? p.ref ?? p.label;
	function walkStates(event: KeyboardEvent): void {
		walkOptions(event, {
			ids: matchingStates.map(stateKey),
			previewId: stateHighlight,
			onpreview: (id) => (stateHighlight = id),
			onenter: (id) => {
				const state = matchingStates.find((p) => stateKey(p) === id);
				if (state) combat.effects.toggleState(state);
			},
			jumpKeys: false,
		});
	}
</script>

<div class="search">
	<span class="search-icon"><Icon name="search" size={13} /></span><input
		placeholder={$_('combat.menu.searchStates')}
		bind:value={stateQuery}
		oninput={() => (stateHighlight = matchingStates[0] ? stateKey(matchingStates[0]) : null)}
		onkeydown={walkStates}
	/>
</div>
<!-- ONE list, ONE row shape: a condition the rules name and a buff a player adds are one
     content type, one act, and — since neither can be held twice — one control. The duration is
     NOT set here: it belongs to the effect once it is on you, where the panel already edits it,
     and a second owner here is what put "10 rds" on a row that ships none. -->
<!-- The menu never closes on a flip. Putting two states on yourself is one visit, and a click
     that dismissed the surface it had just changed would make the same control behave two
     ways. A row held from elsewhere is `aria-disabled`, never `disabled`: it has to take hover
     and focus to say where to end it (ui.md ▸ rule 10), and the editor refuses the press. -->
{#each matchingStates as p (stateKey(p))}
	{@const here = combat.effects.presenceOf(p)}
	{@const mine = here.owned.length > 0}
	{@const elsewhere = !mine && here.foreign.length > 0}
	<button
		class="menu-row"
		class:is-blocked={elsewhere}
		class:is-active={stateKey(p) === stateHighlight}
		aria-pressed={mine || elsewhere}
		aria-disabled={elsewhere ? true : undefined}
		use:provenance={elsewhere ? $_('combat.menu.stateHeldElsewhere') : ''}
		onclick={() => combat.effects.toggleState(p)}
	>
		<span class="main">{p.label}</span><span class="toggle-track" class:on={mine || elsewhere}
		></span>
	</button>
{/each}
<div class="divider-light"></div>
<button
	class="menu-row"
	onclick={() => combat.overlay && (combat.overlay = { ...combat.overlay, kind: 'customeffect' })}
>
	<span class="main">
		<span class="effect-icon"><Icon name="pencil" size={11} /></span><b>
			{$_('combat.menu.customEffect')}
		</b>
	</span><span class="meta">{$_('combat.menu.customEffectMeta')}</span>
</button>

<style>
	/* a row the picker does not own states a fact; it is not a control, so it does not offer one */
	.menu-row.is-blocked:hover {
		background: transparent;
	}
	.menu-row .effect-icon {
		width: var(--size-4-5);
		text-align: center;
		color: var(--color-good);
	}
	.divider-light {
		height: 1px;
		background: var(--color-border);
		margin: var(--space-1) 0;
	}
	.search {
		display: flex;
		align-items: center;
		gap: var(--space-2-5);
		padding: var(--space-3) var(--space-3);
		border-bottom: var(--border-thin) solid var(--color-border);
		font-size: var(--font-size-body);
	}
	.search input {
		all: unset;
		flex: 1;
		color: var(--color-text);
	}
	.search .search-icon {
		color: var(--color-text-muted);
	}
</style>
