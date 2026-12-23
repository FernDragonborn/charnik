<script lang="ts" module>
	/** What the face says of itself by colour. A natural 20 and a natural 1 are the die's own word, the
	 *  other two a save's answer. */
	export const D20_TONE = {
		natural20: 'natural-20',
		natural1: 'natural-1',
		success: 'success',
		failure: 'failure',
	} as const;
	export type D20Tone = (typeof D20_TONE)[keyof typeof D20_TONE];
</script>

<script lang="ts">
	// The d20 as it fell: a hexagon with its result on it, wherever a roll is answered — the last roll,
	// a volley's attacks, a death save, a concentration save.
	let {
		total,
		tone = null,
		lands = false,
	}: {
		total: number;
		tone?: D20Tone | null;
		/** It tumbles in where the press was. For a save that decides something: a line that turns over
		 *  with every roll stays still. */
		lands?: boolean;
	} = $props();
</script>

<b class="d20-face {tone ?? ''}" class:lands>{total}</b>

<style>
	.d20-face {
		flex: none;
		width: 1.875rem;
		height: 1.875rem;
		display: grid;
		place-items: center;
		clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
		background: var(--color-border-strong);
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-body);
	}
	.success {
		background: var(--color-good);
		color: var(--color-bg);
	}
	.failure,
	.natural-1 {
		background: var(--color-danger);
		color: var(--color-bg);
	}
	.natural-20 {
		background: var(--color-resource);
		color: var(--color-bg);
	}
	.lands {
		animation: face-lands 0.45s cubic-bezier(0.3, 1.6, 0.5, 1);
	}
	@keyframes face-lands {
		from {
			opacity: 0;
			transform: rotate(-120deg) scale(0.4);
		}
	}
</style>
