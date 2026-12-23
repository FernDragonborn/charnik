import { focusBack } from '#lib/stores/input-modality.svelte.ts';
import type { Action } from 'svelte/action';

/** Elements that can hold keyboard focus — the tab ring a trapped dialog cycles within, and the
 *  question `provenance` asks before handing a value a tab stop it may already have. */
export const FOCUSABLE =
	'a[href], summary, button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keeps the keyboard's focus inside a modal dialog. Applied to the dialog root, so the trap lives
 * exactly as long as the dialog is open; `dismissOnEscape` on the same node is the way out.
 *
 * On mount the focus goes to the first answer in the dialog's footer, the choice that declines;
 * failing that to the first focusable child, failing that to the panel itself. Tab and Shift+Tab
 * wrap at the ends. On destroy the focus returns to whatever held it before the dialog opened.
 *
 * Pass an element to start the focus there instead: the data-move dialogs open on the safe choice,
 * not the merging one. A separate `$effect(() => btn.focus())` would race this action.
 */
export const trapFocus: Action<HTMLElement, HTMLElement | null | undefined> = (node, initial) => {
	const previouslyFocused = document.activeElement as HTMLElement | null;

	// no visibility filter (offsetParent/getClientRects) — the attention dialogs here never ship
	// hidden focusables, so a display:none control would just be a benign extra tab stop. Add a
	// visibility check if a dialog ever renders hidden focusable elements.
	const focusable = (): HTMLElement[] =>
		[...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((control) => control.tabIndex >= 0);

	// start inside the dialog: the caller's choice, else the first answer — the house footer puts what
	// declines first, so an Enter pressed by habit says no — else the first control, else the panel
	const start =
		initial ??
		node.querySelector<HTMLElement>('.dialog-foot button:not([disabled])') ??
		focusable()[0] ??
		node;
	start.focus();
	// SvelteKit hands the focus to <body> once a navigation settles, which took it from a dialog
	// raised as a page loads (a conflict found at start, the first run)
	requestAnimationFrame(() => {
		if (!node.contains(document.activeElement)) start.focus();
	});

	const onKeydown = (e: KeyboardEvent) => {
		if (e.key !== 'Tab') return;
		const items = focusable();
		const first = items[0];
		const last = items[items.length - 1];
		if (!first || !last) {
			e.preventDefault(); // nothing focusable — keep focus from leaving the dialog
			return;
		}
		const active = document.activeElement;
		// wrap: Shift+Tab off the first → last; Tab off the last → first. Focus outside → pull it back in.
		if (e.shiftKey && (active === first || !node.contains(active))) {
			e.preventDefault();
			last.focus();
		} else if (!e.shiftKey && (active === last || !node.contains(active))) {
			e.preventDefault();
			first.focus();
		}
	};

	node.addEventListener('keydown', onKeydown);
	return {
		destroy() {
			node.removeEventListener('keydown', onKeydown);
			if (previouslyFocused instanceof HTMLElement) focusBack(previouslyFocused);
		},
	};
};
