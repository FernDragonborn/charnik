import { pushState } from '$app/navigation';
import { page } from '$app/state';

/*
 * While a drawer is open the history holds one step for it, so the system Back closes the drawer
 * before it leaves the page: on a phone a press beside a drawer lands on another control, and Back
 * is the one way out that touches nothing (PHONE-DRAWER). The step is SvelteKit's shallow routing,
 * so the URL and the page stay what they are.
 */

/** The open drawers, the last opened last: Back closes only the top one. */
const open: (() => void)[] = [];
/** Steps this module took back out itself, whose popstate is not a press of Back. */
let ownSteps = 0;
let listening = false;

function onBack(): void {
	if (ownSteps > 0) {
		ownSteps--;
		return;
	}
	open.pop()?.();
}

/**
 * Give an opening drawer its history step; the returned function is its closing. Closed in the page
 * — a press, Escape, a swipe — it takes its step back out; closed by Back, the step is already gone.
 * Closed by a navigation, the step is under the new page and is left there.
 */
export function backCloses(close: () => void): () => void {
	const entry = (): void => close();
	open.push(entry);
	// the shallow step is taken at once; what the promise waits on is the page's re-render, nothing to handle
	void pushState('', { ...page.state, drawers: open.length });
	if (!listening) {
		window.addEventListener('popstate', onBack);
		listening = true;
	}
	return () => {
		const at = open.indexOf(entry);
		if (at === -1) return;
		open.splice(at, 1);
		if (page.state.drawers) {
			ownSteps++;
			history.back();
		}
	};
}
