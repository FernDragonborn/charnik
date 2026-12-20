<script lang="ts">
	// What a number or the name in the narrow top block opens (`internals/ui.md` ▸ A narrow window,
	// D5, D10, D11): a surface beside it, floated into the body so no column clips it, closed by a press
	// anywhere else or by Escape — which hands the focus back to what opened it.
	import type { Snippet } from 'svelte';
	import { anchored } from '#lib/actions/anchored.ts';
	import { floatInBody } from '#lib/actions/floatInBody.ts';
	import { dismissOnEscape } from '#lib/actions/dismissOnEscape.ts';
	import { phoneDrawer } from '#lib/actions/phoneDrawer.ts';
	import { playLayout, PLAY_LAYOUT } from '../play-layout.svelte';

	let {
		anchor,
		label,
		onclose,
		children,
	}: { anchor: HTMLElement; label: string; onclose: () => void; children: Snippet } = $props();

	let box = $state<HTMLDivElement>();
	/** On the phone it opens as a drawer along the bottom edge (PHONE-DRAWER). */
	const drawer = playLayout.current === PLAY_LAYOUT.phone;
	// the focus goes to the surface itself, not its first control: a value there would open its own
	// explanation over the very thing that was just asked to be read; Tab walks on from it. A surface
	// that asks for typing — the hit points' amount — gives it to its field, which explains nothing
	// and is what the key the player is already pressing is for
	$effect(() => {
		if (!box || box.contains(document.activeElement)) return;
		const field = box.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
		if (!field) return box.focus();
		// what stands in it is replaced by what is typed, not added to
		field.focus();
		field.select();
	});
	// the anchor is read BEFORE closing: once the caller has let go of what is open, the prop no
	// longer names the control the focus belongs back on
	const closeToAnchor = () => {
		const back = anchor;
		onclose();
		back.focus();
	};
</script>

<div
	bind:this={box}
	class:head-popover={!drawer}
	role="dialog"
	aria-label={label}
	tabindex="-1"
	use:floatInBody
	use:anchored={{ anchor, onclose, docked: drawer }}
	use:phoneDrawer={drawer ? onclose : null}
	use:dismissOnEscape={closeToAnchor}
>
	{@render children()}
</div>

<style>
	.head-popover {
		position: fixed;
		z-index: 61;
		max-width: min(24rem, calc(100vw - 2 * var(--space-2)));
		padding: var(--space-3);
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-md);
		box-shadow: var(--shadow-2);
	}
</style>
