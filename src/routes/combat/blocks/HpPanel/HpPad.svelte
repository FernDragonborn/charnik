<script lang="ts">
	// The hit points under a finger (P7, `internals/ui.md` ▸ The hit-point block): the amount on top
	// with what it becomes after the character's defenses, every damage type as its glyph with the
	// defense marked on it, the number pad, and Damage, Heal and Temp HP. One amount serves all three,
	// and the press says which it is — the sheet's field keeps the hit apart from the healing, but
	// here the three presses stand together and name themselves.
	import { untrack } from 'svelte';
	import DamageIcon from '#lib/components/DamageIcon.svelte';
	import { DAMAGE_TYPES } from '#lib/components/damage-glyphs.ts';
	import NumberPad from '#lib/components/NumberPad.svelte';
	import { padAmount } from '#lib/components/number-pad.ts';
	import { damageTypeLabel } from '#lib/combat/damage-parts.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { combat } from '../../combat-view-model.svelte';
	import { DEFENCE_MARK } from './hit-line';
	import { HP_ACT, type HpAct } from './hp-act';

	// act: the sheet's block has already asked what happened (`HpActs`), so the pad offers that alone
	let { ondone, act }: { ondone: () => void; act?: HpAct } = $props();
	const offers = (one: HpAct) => !act || act === one;

	const hp = combat.hp;
	let typed = $state(String(untrack(() => (offers(HP_ACT.damage) ? hp.hpAmount : hp.healAmount))));
	const amount = $derived(padAmount(typed));
	const type = $derived(hp.damageType);
	const preview = $derived(hp.previewOf({ amount, type }));
	const takes = $derived(preview ? preview.final : amount);

	function damage() {
		hp.hpAmount = amount;
		combat.damage();
		ondone();
	}
	function heal() {
		hp.healAmount = amount;
		combat.heal();
		ondone();
	}
	function tempHp() {
		hp.healAmount = amount;
		hp.setTempHp();
		ondone();
	}
</script>

<div class="hp-pad">
	<p class="pad-readout" aria-live="polite">
		<b class="pad-amount">{amount}</b>
		{#if type && offers(HP_ACT.damage)}
			<span class="pad-said">
				<DamageIcon {type} size={16} />
				{damageTypeLabel(type, $_)}{#if preview}
					&nbsp;· <b class="defence-mark {preview.bucket}">{DEFENCE_MARK[preview.bucket]}</b>
					{$_('combat.hp.pad.takes', { values: { final: preview.final } })}{/if}
			</span>
		{/if}
	</p>
	{#if offers(HP_ACT.damage)}<div
			class="pad-types"
			role="group"
			aria-label={$_('combat.hp.damageTypeLabel')}
		>
			{#each DAMAGE_TYPES as option (option)}
				{@const defence = hp.defenceAgainst(option)}
				{@const mark = defence ? DEFENCE_MARK[defence] : ''}
				<button
					type="button"
					class="pad-type"
					class:on={type === option}
					aria-pressed={type === option}
					aria-label={mark ? `${damageTypeLabel(option, $_)} ${mark}` : damageTypeLabel(option, $_)}
					onclick={() => (hp.damageType = type === option ? null : option)}
				>
					<DamageIcon type={option} size={20} />{#if defence}<b
							class="defence-mark pad-type-mark {defence}"
						>
							{mark}
						</b>{/if}
				</button>
			{/each}
		</div>{/if}
	<NumberPad bind:typed />
	<div class="pad-presses">
		{#if offers(HP_ACT.damage)}<button
				type="button"
				class="btn pad-damage"
				disabled={amount <= 0}
				onclick={damage}
			>
				{$_('combat.hp.pad.damage', { values: { amount: takes } })}
			</button>{/if}
		{#if offers(HP_ACT.heal)}<button
				type="button"
				class="btn pad-heal"
				disabled={amount <= 0}
				onclick={heal}
			>
				{$_('combat.hp.heal')}
			</button>{/if}
		{#if offers(HP_ACT.temp)}<button type="button" class="btn pad-temp" onclick={tempHp}>
				{$_('combat.hp.tempHp')}
			</button>{/if}
	</div>
</div>

<style>
	.hp-pad {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		inline-size: min(22rem, calc(100vw - 4 * var(--space-2)));
	}
	.pad-readout {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		margin: 0;
		min-block-size: var(--size-9);
	}
	.pad-amount {
		font-family: var(--font-display);
		font-size: var(--font-size-xl);
		font-variant-numeric: tabular-nums;
	}
	.pad-said {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}
	.pad-types {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: var(--space-1);
	}
	.pad-type {
		position: relative;
		display: grid;
		place-items: center;
		min-block-size: var(--size-touch);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-md);
		background: none;
		color: var(--color-text);
		touch-action: manipulation;
	}
	.pad-type.on {
		border-color: var(--color-accent);
		background: var(--color-accent-soft);
	}
	.pad-type-mark {
		position: absolute;
		inset-block-start: 0;
		inset-inline-end: var(--space-0-5);
		font-size: var(--font-size-xs);
	}
	.pad-presses {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: 1fr;
		gap: var(--space-1-5);
	}
	.pad-presses .btn {
		min-block-size: var(--size-touch);
	}
	/* red is the damage press and nothing else; healing is the green, temporary hit points its
	   softer shade, as on the sheet */
	.pad-damage {
		background: var(--color-accent-deep);
		border-color: var(--color-accent-deep);
		color: var(--color-accent-text);
	}
	.pad-heal {
		border-color: var(--color-good);
		color: var(--color-good);
	}
	.pad-temp {
		background: var(--color-good-soft);
		border-color: var(--color-good-line);
		color: var(--color-good);
	}
</style>
