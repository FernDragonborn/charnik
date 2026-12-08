<script lang="ts">
	// A filter / tag chip. Color-only "on" variant, tokens-based.
	import type { Snippet } from 'svelte';
	let {
		active = false,
		onclick,
		children,
	}: { active?: boolean; onclick?: () => void; children: Snippet } = $props();
</script>

<button class="chip" class:on={active} aria-pressed={active} type="button" {onclick}
	>{@render children()}</button
>

<style>
	.chip {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-xs);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
		padding: var(--space-1) var(--space-2);
		color: var(--color-text-muted);
		background: transparent;
		cursor: pointer;
	}
	.chip.on {
		background: var(--color-surface-2);
		color: var(--color-text);
		border-color: var(--color-border-strong);
	}
</style>
