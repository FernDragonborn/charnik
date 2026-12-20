import type { Action } from 'svelte/action';
import { backCloses } from './back-closes.ts';
import { pullToReveal } from './pullToReveal.ts';

/** The class the drawer is drawn with (`components.css`), and the one it wears while a finger
 *  draws it down. */
const DRAWER_CLASS = 'phone-drawer';
const PULLING_CLASS = 'pulling';

/**
 * A surface that opens as a drawer along the phone's bottom edge (PHONE-DRAWER): drawn down by a
 * finger from its top it follows and closes past the pull's commit, and the system Back closes it
 * first. `null` leaves the surface as it is — the same surface is a popover on a wider screen.
 */
export const phoneDrawer: Action<HTMLElement, (() => void) | null> = (node, initial) => {
	if (!initial) return;
	let close = initial;
	node.classList.add(DRAWER_CLASS);
	const release = backCloses(() => close());
	// A browser that resizes the page for the keyboard (`interactive-widget` in app.html) leaves no
	// inset; one that only shrinks what is seen — Safari — gets the drawer lifted by the keyboard's
	// height, so the tray's Roll is not under it.
	const viewport = window.visualViewport;
	const lift = (): void => {
		if (!viewport) return;
		const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
		node.style.setProperty('--keyboard-inset', `${inset}px`);
	};
	viewport?.addEventListener('resize', lift);
	lift();
	const pull = pullToReveal(node, {
		scroller: () => node,
		onPull: (distance) => {
			node.classList.add(PULLING_CLASS);
			node.style.setProperty('--drawer-pull', `${distance}px`);
		},
		onRelease: (committed) => {
			node.classList.remove(PULLING_CLASS);
			node.style.removeProperty('--drawer-pull');
			if (committed) close();
		},
	});
	return {
		update(next) {
			if (next) close = next;
		},
		destroy() {
			if (pull) pull.destroy?.();
			viewport?.removeEventListener('resize', lift);
			release();
		},
	};
};
