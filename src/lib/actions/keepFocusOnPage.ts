import { FOCUSABLE } from './trapFocus';

/** A pen presses like a finger: neither comes with a Tab key. */
const MOUSE_POINTER = 'mouse';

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
 * on-screen keyboard over an input. A key pressed since (a keyboard joined to a phone) turns it
 * back on.
 */
export function keepFocusOnPage(root: Document = document): () => void {
	let lastPressByFinger = false;
	const onPointerDown = (event: PointerEvent) => {
		lastPressByFinger = event.pointerType !== MOUSE_POINTER;
	};
	const onKeyDown = () => {
		lastPressByFinger = false;
	};
	const onFocusOut = (event: FocusEvent) => {
		const lost = event.target;
		if (lastPressByFinger || event.relatedTarget || !(lost instanceof Element)) return;
		const ancestors: Element[] = [];
		for (let at = lost.parentElement; at; at = at.parentElement) ancestors.push(at);
		requestAnimationFrame(() => {
			if (lost.isConnected) return;
			const active = root.activeElement;
			if (active && active !== root.body) return;
			const home = ancestors.find((at) => at.isConnected && at !== root.body);
			const target =
				home?.querySelector<HTMLElement>(FOCUSABLE) ??
				(home instanceof HTMLElement && home.tabIndex >= 0 ? home : null) ??
				root.getElementById('main');
			target?.focus({ preventScroll: true });
		});
	};
	root.addEventListener('pointerdown', onPointerDown, true);
	root.addEventListener('keydown', onKeyDown, true);
	root.addEventListener('focusout', onFocusOut, true);
	return () => {
		root.removeEventListener('pointerdown', onPointerDown, true);
		root.removeEventListener('keydown', onKeyDown, true);
		root.removeEventListener('focusout', onFocusOut, true);
	};
}
