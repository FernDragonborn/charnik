<script lang="ts">
	import { focusBack } from '#lib/stores/input-modality.svelte.ts';
	// The hit line under a finger: the amount and its type as one press that opens the number pad
	// (`HpPad`), since a field would call up the phone's keyboard over half the sheet.
	import DamageIcon from '#lib/components/DamageIcon.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { damageTypeLabel } from '#lib/combat/damage-parts.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { combat } from '../../combat-view-model.svelte';
	import HeadPopover from '../../narrow/HeadPopover.svelte';
	import HpPad from './HpPad.svelte';
	import { DEFENCE_MARK } from './hit-line';

	const hp = combat.hp;
	const said = $derived(hp.damageType);
	const defence = $derived(hp.defenceAgainst(said));
	let anchor = $state<HTMLElement | null>(null);
</script>

<button
	type="button"
	class="hit-pad-open"
	aria-haspopup="dialog"
	aria-expanded={anchor !== null}
	aria-label={$_('combat.hp.hitField')}
	onclick={(event) => (anchor = anchor ? null : event.currentTarget)}
>
	<b>{hp.hpAmount}</b>
	{#if said}
		<DamageIcon type={said} size={14} />
		<span class="visually-hidden">{damageTypeLabel(said, $_)}</span>
		{#if defence}<b class="defence-mark {defence}">{DEFENCE_MARK[defence]}</b>{/if}
	{/if}
	<span class="hit-pad-minus"><Icon name="minus" size={16} /></span>
</button>
{#if anchor}
	<HeadPopover {anchor} label={$_('combat.hp.hitPoints')} onclose={() => (anchor = null)}>
		<HpPad
			ondone={() => {
				const back = anchor;
				anchor = null;
				focusBack(back);
			}}
		/>
	</HeadPopover>
{/if}

<style>
	.hit-pad-open {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-block-size: var(--size-touch);
		inline-size: 100%;
		min-inline-size: var(--size-touch);
		padding: 0 var(--space-2);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text);
		font: inherit;
		font-variant-numeric: tabular-nums;
	}
	/* it opens the damage first: the minus says so, in the muted ink, since red is the press itself */
	.hit-pad-minus {
		display: inline-flex;
		margin-inline-start: auto;
		color: var(--color-text-muted);
	}
</style>
