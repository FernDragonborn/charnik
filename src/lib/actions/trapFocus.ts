import type { Action } from 'svelte/action';

/** Elements that can hold keyboard focus — the tab ring a trapped dialog cycles within, and the
 *  question `provenance` asks before handing a value a tab stop it may already have. */
export const FOCUSABLE =
	'a[href], summary, button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Trap keyboard focus inside a modal dialog (AUDIT F8) — the accessibility half the `.dialog` shell
 * was missing: backdrop-click + Escape already close it, but Tab could still walk out into the page
 * behind. Applied to the dialog root, so the trap lives exactly as long as the dialog is open.
 *
 * On mount it moves focus to the first answer in the dialog's footer (else the first focusable
 * child, else the panel itself), so keyboard users start inside and on the choice that declines;
 * Tab / Shift+Tab wrap at the ends instead of escaping; on destroy it restores focus to whatever was
 * focused before the dialog opened (so the trigger regains focus). Pairs with `dismissOnEscape` on
 * the same node.
 *
 * Pass an element to start focus THERE instead of on the first control — a dialog whose first button
 * isn't the one to land on (the data-move dialogs open on the safe choice, not the merging one).
 * Declaring it here beats a separate `$effect(() => btn.focus())` racing the action for the focus.
 */
/** Back or forth along the arrows, by the physical key. */
const BUTTON_STEP: Record<string, -1 | 1> = {
	ArrowLeft: -1,
	ArrowUp: -1,
	ArrowRight: 1,
	ArrowDown: 1,
};

/**
 * A dialog's answers are a row a hand reaches for with the arrows as much as with Tab: from a button,
 * an arrow moves to the previous or next button, wrapping. Only from a BUTTON, and only when nothing
 * inside took the key first — a text field, a list or a group of options keeps its arrows.
 */
function stepAmongButtons(node: HTMLElement, e: KeyboardEvent): boolean {
	const by = BUTTON_STEP[e.code];
	const active = document.activeElement;
	if (!by || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
	if (!(active instanceof HTMLButtonElement) || !node.contains(active)) return false;
	const buttons = [...node.querySelectorAll<HTMLButtonElement>('button:not([disabled])')].filter(
		(button) => button.tabIndex >= 0,
	);
	const at = buttons.indexOf(active);
	const next = buttons[(at + by + buttons.length) % buttons.length];
	if (at < 0 || !next) return false;
	e.preventDefault();
	next.focus();
	return true;
}

export const trapFocus: Action<HTMLElement, HTMLElement | null | undefined> = (node, initial) => {
	const previouslyFocused = document.activeElement as HTMLElement | null;

	// ponytail: no visibility filter (offsetParent/getClientRects) — the attention dialogs here never
	// ship hidden focusables, so a display:none control would just be a benign extra tab stop. Add a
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
		if (stepAmongButtons(node, e)) return;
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
			previouslyFocused?.focus?.();
		},
	};
};
