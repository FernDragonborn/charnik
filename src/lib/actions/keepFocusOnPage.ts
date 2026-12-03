import { FOCUSABLE } from './trapFocus';

/**
 * A control that takes itself off the page — a deleted row's ✕, a mode switch that redraws its
 * pane, a card a save replaces — drops the keyboard's focus on `<body>`, and the next Tab starts
 * over from the top of the document (audit-ui A10, B17, C7). Installed once for the whole app: when
 * the element that held the focus is gone and nothing else took it, the focus goes to the first
 * control of the nearest region still standing, or to that region itself.
 *
 * Only a REMOVAL is answered. A blur onto nothing — a press on empty space — leaves the element
 * where it was, and the player meant it; and a surface that hands the focus on by itself (a dialog
 * back to its trigger) has done so before this looks.
 */
export function keepFocusOnPage(root: Document = document): () => void {
	const onFocusOut = (event: FocusEvent) => {
		const lost = event.target;
		if (event.relatedTarget || !(lost instanceof Element)) return;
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
	root.addEventListener('focusout', onFocusOut, true);
	return () => root.removeEventListener('focusout', onFocusOut, true);
}
