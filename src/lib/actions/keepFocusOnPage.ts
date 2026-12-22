import { FOCUSABLE } from './trapFocus';
import { inputModality } from '#lib/stores/input-modality.svelte.ts';

/** The control that holds the focus, with what stood around it while it was still on the page: a
 *  removed element has lost its chain of parents. */
interface FocusHolder {
	element: Element;
	ancestors: Element[];
	/** Its `focusout` has been heard. */
	announced: boolean;
}

function holderOf(element: Element): FocusHolder {
	const ancestors: Element[] = [];
	for (let at = element.parentElement; at; at = at.parentElement) ancestors.push(at);
	return { element, ancestors, announced: false };
}

/**
 * A control that takes itself off the page — a deleted row's ✕, a mode switch that redraws its
 * pane, a card a save replaces — drops the keyboard's focus on `<body>`, and the next Tab starts
 * over from the top of the document. Installed once for the whole app: when
 * the element that held the focus is gone and nothing else took it, the focus goes to the first
 * control of the nearest region still standing, or to that region itself.
 *
 * Only a REMOVAL is answered. A blur onto nothing — a press on empty space — leaves the element
 * where it was, and the player meant it; and a surface that hands the focus on by itself (a dialog
 * back to its trigger) has done so before this looks.
 *
 * Nor is a removal a finger made: a finger has no Tab to resume, and the focus put back would draw
 * what is there for the keyboard — the skip link, the first control on the page — and raise the
 * on-screen keyboard over an input. A keyboard joined to a phone turns it back on with its first
 * key (`inputModality`).
 *
 * Chromium says a removal with a `focusout` and WebKit says nothing, so the document is watched for
 * it. Where the engine was silent the event is sent from the nearest ancestor left, and everything
 * else that waits on `focusout` (the tucked top bar, a dialog's halo) hears a removal in both.
 */
export function keepFocusOnPage(root: Document = document): () => void {
	const focusedNow = root.activeElement;
	let holder = focusedNow && focusedNow !== root.body ? holderOf(focusedNow) : null;

	const rescueIfRemoved = (left: FocusHolder) => {
		const { byFinger } = inputModality;
		requestAnimationFrame(() => {
			if (left.element.isConnected) {
				// the window losing the focus says `focusout` too, and the element keeps it
				if (root.activeElement === left.element) left.announced = false;
				else if (holder === left) holder = null;
				return;
			}
			if (holder === left) holder = null;
			const active = root.activeElement;
			if (byFinger || (active && active !== root.body)) return;
			const home = left.ancestors.find((at) => at.isConnected && at !== root.body);
			const target =
				home?.querySelector<HTMLElement>(FOCUSABLE) ??
				(home instanceof HTMLElement && home.tabIndex >= 0 ? home : null) ??
				root.getElementById('main');
			target?.focus({ preventScroll: true });
		});
	};
	const onFocusIn = (event: FocusEvent) => {
		if (event.target instanceof Element) holder = holderOf(event.target);
	};
	const onFocusOut = (event: FocusEvent) => {
		if (!holder || event.target !== holder.element) return;
		holder.announced = true;
		if (!event.relatedTarget) rescueIfRemoved(holder);
	};
	const removals = new MutationObserver(() => {
		if (!holder || holder.announced || holder.element.isConnected) return;
		const gone = holder;
		gone.announced = true;
		gone.ancestors
			.find((at) => at.isConnected)
			?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
		rescueIfRemoved(gone);
	});
	root.addEventListener('focusin', onFocusIn, true);
	root.addEventListener('focusout', onFocusOut, true);
	removals.observe(root, { childList: true, subtree: true });
	return () => {
		root.removeEventListener('focusin', onFocusIn, true);
		root.removeEventListener('focusout', onFocusOut, true);
		removals.disconnect();
	};
}
