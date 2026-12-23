<script lang="ts">
	import { focusBack } from '#lib/stores/input-modality.svelte.ts';
	// What a number or the name in the narrow top block opens (`internals/ui.md` ▸ A narrow window,
	// D5, D10): a surface beside it, floated into the body so no column clips it, closed by a press
	// anywhere else or by Escape — which hands the focus back to what opened it.
	import { untrack, type Snippet } from 'svelte';
	import { anchored } from '#lib/actions/anchored.ts';
	import { floatInBody } from '#lib/actions/floatInBody.ts';
	import { dismissOnEscape } from '#lib/actions/dismissOnEscape.ts';
	import { backCloses } from '#lib/actions/back-closes.ts';
	import { phoneDrawer } from '#lib/actions/phoneDrawer.ts';
	import { playLayout, PLAY_LAYOUT } from '../play-layout.svelte';

	let {
		anchor,
		label,
		onclose,
		drawer = false,
		children,
	}: {
		anchor: HTMLElement;
		label: string;
		onclose: () => void;
		/** On the phone, rises from the bottom edge instead: a pad of keys is pressed by the thumb,
		 *  which is down there, wherever on the screen the count it changes stands. */
		drawer?: boolean;
		children: Snippet;
	} = $props();

	let box = $state<HTMLDivElement>();
	/** On the phone it drops from the head across the screen's width, where the finger that opened
	 *  it already is — a drawer from the bottom edge would send the thumb back down for a choice
	 *  made up top — and the system Back closes it first. */
	const phone = playLayout.current === PLAY_LAYOUT.phone;
	const sheet = $derived(phone && !drawer);
	$effect(() => {
		if (!sheet) return;
		// under what it was opened from: the head, or the surface the head opened (the rests' clock)
		const opener = anchor.closest('.head-popover') ?? anchor.closest('.narrow-head');
		if (box && opener) box.style.top = `${opener.getBoundingClientRect().bottom}px`;
		// untracked: the step it takes changes the page's state, which would run this again
		return untrack(() => backCloses(onclose));
	});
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
		focusBack(back);
	};
</script>

<div
	bind:this={box}
	class="head-popover"
	class:head-sheet={sheet}
	role="dialog"
	aria-label={label}
	tabindex="-1"
	use:floatInBody
	use:anchored={{ anchor, onclose, docked: phone }}
	use:phoneDrawer={phone && drawer ? onclose : null}
	use:dismissOnEscape={closeToAnchor}
>
	{@render children()}
</div>

<style>
	/* a drawer wears the house drawer's shape (`components.css`) instead */
	.head-popover:not(:global(.phone-drawer)) {
		position: fixed;
		z-index: 61;
		max-width: min(24rem, calc(100vw - 2 * var(--space-2)));
		padding: var(--space-3);
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-md);
		box-shadow: var(--shadow-2);
	}
	.head-sheet {
		inset-inline: var(--space-2);
		max-width: none;
		max-height: 70dvh;
		overflow: auto;
	}
</style>
