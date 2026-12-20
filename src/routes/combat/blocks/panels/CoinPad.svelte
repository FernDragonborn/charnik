<script lang="ts">
	import { focusBack } from '#lib/stores/input-modality.svelte.ts';
	// One coin under a finger (P15, `internals/ui.md` ▸ A narrow window): its count as a press that
	// opens the number pad, which spends or gains an amount rather than retyping the total. Change is
	// not made across coins: which coins a table pays with is the player's call, not the purse's.
	import NumberPad from '#lib/components/NumberPad.svelte';
	import { padAmount } from '#lib/components/number-pad.ts';
	import { _ } from '#lib/i18n/index.ts';
	import HeadPopover from '../../narrow/HeadPopover.svelte';

	let { coin, count, onset }: { coin: string; count: number; onset: (count: number) => void } =
		$props();

	let anchor = $state<HTMLElement | null>(null);
	let typed = $state('');
	const amount = $derived(padAmount(typed));
	const name = $derived($_(`coinNameLong.${coin}`));

	function open(event: MouseEvent & { currentTarget: HTMLElement }) {
		typed = '';
		anchor = anchor ? null : event.currentTarget;
	}
	function settle(next: number) {
		const back = anchor;
		onset(next);
		anchor = null;
		focusBack(back);
	}
</script>

<button
	type="button"
	class="coin-pad-open"
	aria-haspopup="dialog"
	aria-expanded={anchor !== null}
	aria-label={`${name} ${count}`}
	onclick={open}
>
	{count}
</button>
{#if anchor}
	<HeadPopover {anchor} label={name} onclose={() => (anchor = null)} drawer>
		<div class="coin-pad">
			<p class="coin-pad-readout" aria-live="polite">
				<b>{amount}</b>
				<span>{$_('combat.inventory.coinPad.holds', { values: { name, count } })}</span>
			</p>
			<NumberPad bind:typed />
			<div class="coin-pad-presses">
				<button
					type="button"
					class="btn"
					disabled={amount <= 0 || amount > count}
					onclick={() => settle(count - amount)}
				>
					{$_('combat.inventory.coinPad.spend', { values: { amount } })}
				</button>
				<button
					type="button"
					class="btn primary"
					disabled={amount <= 0}
					onclick={() => settle(count + amount)}
				>
					{$_('combat.inventory.coinPad.gain', { values: { amount } })}
				</button>
			</div>
		</div>
	</HeadPopover>
{/if}

<style>
	.coin-pad-open {
		min-inline-size: var(--size-touch);
		min-block-size: var(--size-touch);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text);
		font: inherit;
		font-variant-numeric: tabular-nums;
		touch-action: manipulation;
	}
	.coin-pad {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		inline-size: min(18rem, calc(100vw - 4 * var(--space-2)));
	}
	/* in the phone's drawer the keys take its width: the thumb finds a wide key without looking */
	:global(.phone-drawer) .coin-pad {
		inline-size: auto;
	}
	.coin-pad-readout {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		margin: 0;
	}
	.coin-pad-readout b {
		font-family: var(--font-display);
		font-size: var(--font-size-xl);
		font-variant-numeric: tabular-nums;
	}
	.coin-pad-readout span {
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}
	.coin-pad-presses {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-1-5);
	}
	.coin-pad-presses .btn {
		min-block-size: var(--size-touch);
	}
</style>
