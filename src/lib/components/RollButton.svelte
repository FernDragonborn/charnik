<script lang="ts">
	// The one shared roll affordance. Plain click = instant roll + toast; shift-click = open the
	// dice tray (via the openDiceTray CONTRACT, not a concrete tray) prefilled with the same formula.
	// Every dice roll in the app routes through here, so the modifier convention + the tray hook live in one
	// place. Content (the label/emoji) is the caller's; `variant` picks the look.
	import { provenance } from '#lib/actions/provenance.ts';
	import type { Snippet } from 'svelte';
	import { rollFormulaEntry, wantsTray } from '#lib/combat/roll.ts';
	import { toastRoll } from '#lib/dice/roll-toast.ts';
	import { openDiceTray } from '#lib/dice/tray.svelte.ts';

	let {
		formula,
		label,
		variant = 'pill',
		title,
		children,
	}: {
		/** Dice formula to roll / prefill the tray ("8d6", "1d20"). */
		formula: string;
		/** Human label for the toast / tray. */
		label: string;
		/** Visual style: a bordered pill (spell effects) or a bare icon (inline, e.g. monster HP). */
		variant?: 'pill' | 'icon';
		title?: string;
		children?: Snippet;
	} = $props();

	function onClick(e: MouseEvent) {
		// modifier-click hands off to the tray (richer: adv/dis, mods) instead of rolling instantly
		if (wantsTray(e)) {
			openDiceTray({ label, formula });
			return;
		}
		toastRoll(rollFormulaEntry(label, formula));
	}
</script>

<button
	class="roll {variant}"
	use:provenance={title}
	aria-label={variant === 'icon' ? title : undefined}
	onclick={onClick}
>
	{@render children?.()}
</button>

<style>
	.roll.pill {
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		color: var(--color-accent-bright);
		border: var(--border-thin) solid var(--color-accent);
		border-radius: var(--radius-sm);
		padding: var(--space-1) var(--space-2-5);
		cursor: pointer;
		background: transparent;
	}
	.roll.pill:hover {
		background: var(--color-accent-soft);
	}
	.roll.icon {
		border: 0;
		background: transparent;
		color: var(--color-accent-bright);
		cursor: pointer;
		font-size: var(--font-size-xs);
		padding: 0 0 0 var(--space-0-5);
	}
</style>
