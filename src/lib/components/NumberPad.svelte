<script lang="ts">
	// One pad for every amount under a finger (`internals/ui.md` ▸ A narrow window): the hit points,
	// the purse and the tray's modifier. The phone's own keyboard is never asked for — it covers half
	// the sheet and offers letters for a number. The amount itself is the caller's to show, with
	// whatever it becomes; the pad only types it.
	import { _ } from '#lib/i18n/index.ts';
	import Icon from './Icon.svelte';
	import { PAD_KEY, pressPadKey, type PadKey } from './number-pad.ts';

	let {
		typed = $bindable(),
		signed = false,
	}: {
		/** What has been typed (`number-pad.ts`): the caller reads it through `padAmount`/`padText`. */
		typed: string;
		/** A ± key where Clear stands, for an amount that may be negative. */
		signed?: boolean;
	} = $props();

	/** Nothing pressed since the pad opened: the first digit replaces the amount it opened with. */
	let fresh = $state(true);

	function press(key: PadKey) {
		typed = pressPadKey(typed, key, fresh);
		fresh = false;
	}

	const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
	const corner = $derived(signed ? PAD_KEY.sign : PAD_KEY.clear);
</script>

<div class="number-pad" role="group" aria-label={$_('numberPad.label')}>
	{#each DIGITS as digit (digit)}
		<button type="button" class="pad-key" onclick={() => press(digit)}>{digit}</button>
	{/each}
	<button
		type="button"
		class="pad-key pad-aside"
		aria-label={$_(signed ? 'numberPad.sign' : 'numberPad.clear')}
		onclick={() => press(corner)}
	>
		{signed ? '±' : 'C'}
	</button>
	<button type="button" class="pad-key" onclick={() => press('0')}>0</button>
	<button
		type="button"
		class="pad-key pad-aside"
		aria-label={$_('numberPad.back')}
		onclick={() => press(PAD_KEY.back)}
	>
		<Icon name="delete" size={20} />
	</button>
</div>

<style>
	.number-pad {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--space-1-5);
	}
	.pad-key {
		display: grid;
		place-items: center;
		min-block-size: var(--size-touch);
		border: none;
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		color: var(--color-text);
		font: inherit;
		font-family: var(--font-display);
		font-size: var(--font-size-lg);
		font-weight: 600;
		touch-action: manipulation;
	}
	.pad-key:active {
		background: var(--color-border);
	}
	.pad-aside {
		color: var(--color-text-muted);
	}
</style>
