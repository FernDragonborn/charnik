<script lang="ts">
	// A pool of uses or slots as a finger works it (P5): one press spends one, one regains one, and
	// Restore refills it — where a row of 12px pips 4px apart cannot be hit by a finger. It
	// speaks in the pips' own terms: each press is the pip index the pip row would have been handed,
	// so the play action behind it is the same one a mouse reaches.
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';

	let {
		name,
		left,
		full,
		restorable = false,
		onpip,
	}: {
		name: string;
		left: number;
		full: number;
		/** Offer Restore — the spell slots' header asks for it (P5). */
		restorable?: boolean;
		onpip: (index: number) => void;
	} = $props();
</script>

<span class="pool-stepper">
	<span class="stepper">
		<button
			type="button"
			aria-label={$_('combat.pool.spendOne', { values: { name } })}
			disabled={left === 0}
			onclick={() => onpip(left - 1)}
		>
			<Icon name="minus" size={13} />
		</button>
		<span class="base">{left}<small>/{full}</small></span>
		<button
			type="button"
			aria-label={$_('combat.pool.regainOne', { values: { name } })}
			disabled={left === full}
			onclick={() => onpip(left)}
		>
			<Icon name="plus" size={13} />
		</button>
	</span>
	{#if restorable}
		<button
			type="button"
			class="restore"
			aria-label={$_('combat.pool.restoreAll', { values: { name } })}
			title={$_('combat.pool.restore')}
			disabled={left === full}
			onclick={() => onpip(full - 1)}
		>
			<Icon name="rotate-ccw" size={14} />
		</button>
	{/if}
</span>

<style>
	/* the press keeps a finger's 32px floor; the row it sits in comes down from 44px to it */
	.pool-stepper {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}
	.pool-stepper .stepper {
		border-color: var(--color-border-strong);
		border-radius: var(--radius-full);
	}
	.pool-stepper .stepper button {
		inline-size: var(--size-8);
		block-size: var(--size-8);
	}
	.restore {
		display: inline-grid;
		place-items: center;
		inline-size: var(--size-8);
		block-size: var(--size-8);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-full);
		background: none;
		color: var(--color-text-muted);
		cursor: pointer;
	}
	.restore:hover:not(:disabled) {
		color: var(--color-text);
		border-color: var(--color-border-strong);
	}
	.pool-stepper .stepper button:disabled,
	.restore:disabled {
		opacity: 0.4;
		cursor: default;
	}
	small {
		color: var(--color-text-muted);
		font-size: var(--font-size-xs);
	}
</style>
