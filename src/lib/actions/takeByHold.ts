import type { Action } from 'svelte/action';
import { touchHoldDrifted, touchHoldMs } from './dragMotion';

/** What a finger did with a taken element: let it go where it was taken, or carried it elsewhere. */
export type HoldRelease = {
	/** True when the finger let go on the element itself — the hold was the whole gesture. */
	stayed: boolean;
	/** What lies under the finger where it let go; the taken element itself is not in the way. */
	under: Element | null;
};

export type HoldHandlers = {
	/** The hold has armed: the element is the finger's now. */
	onTake?: () => void;
	/** The finger is off it, however it ended — a release, or a cancel the browser made. */
	onLetGo?: () => void;
	/** The finger lifted: where, and whether it carried it. */
	onRelease: (release: HoldRelease) => void;
};

/** Set while a finger holds the element, so its look can say it is taken. */
export const TAKEN_ATTRIBUTE = 'data-taken';

/**
 * A finger's drag, for an element a mouse drags natively (`draggable`): a finger has no HTML drag on
 * every phone, and where it has one the long-press that starts it also opens the browser's own menu.
 * So a finger TAKES the element by holding still for the player's hold length (`touchHoldMs`), the
 * same wait a row's drag and a row's menu ask; drifting first is a scroll, and gives it up. Taken, it
 * follows the finger and the page does not scroll under it; let go, `onRelease` hears where.
 *
 * Touch events, not pointer events, as `contextAct` uses: only a `touchmove` can still refuse the
 * scroll once the finger is down, and a held finger has not scrolled yet.
 */
export const takeByHold: Action<HTMLElement, HoldHandlers> = (node, initialHandlers) => {
	let handlers = initialHandlers;
	let gesture: AbortController | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;

	function finish(): void {
		gesture?.abort();
		gesture = undefined;
		clearTimeout(timer);
		if (node.hasAttribute(TAKEN_ATTRIBUTE)) handlers.onLetGo?.();
		node.removeAttribute(TAKEN_ATTRIBUTE);
		node.style.removeProperty('translate');
	}

	function onTouchStart(event: TouchEvent): void {
		const start = event.touches[0];
		if (!start || event.touches.length !== 1) return finish();
		finish();
		let held = false;
		// where it sat when taken: a release inside it is a hold, not a carry, however the finger shook
		const home = node.getBoundingClientRect();
		gesture = new AbortController();
		const phase = { capture: true, signal: gesture.signal };
		const doc = node.ownerDocument;
		const fingerOf = (list: TouchList) =>
			Array.from(list).find((touch) => touch.identifier === start.identifier);
		doc.addEventListener(
			'touchmove',
			(move) => {
				const finger = fingerOf(move.touches);
				if (!finger) return;
				if (!held) {
					if (touchHoldDrifted(start, finger)) finish();
					return;
				}
				move.preventDefault();
				node.style.setProperty(
					'translate',
					`${finger.clientX - start.clientX}px ${finger.clientY - start.clientY}px`,
				);
			},
			{ ...phase, passive: false },
		);
		doc.addEventListener('touchcancel', finish, phase);
		doc.addEventListener(
			'touchend',
			(end) => {
				const finger = fingerOf(end.changedTouches);
				if (!finger) return;
				if (!held) return finish();
				// the hold consumes its release: no click to retype the pill behind it
				end.preventDefault();
				node.style.setProperty('visibility', 'hidden');
				const under = doc.elementFromPoint(finger.clientX, finger.clientY);
				node.style.removeProperty('visibility');
				finish();
				const stayed =
					finger.clientX >= home.left &&
					finger.clientX <= home.right &&
					finger.clientY >= home.top &&
					finger.clientY <= home.bottom;
				handlers.onRelease({ stayed, under });
			},
			{ ...phase, passive: false },
		);
		// the browser's own long-press menu would open over a taken element
		doc.addEventListener('contextmenu', (menu) => held && menu.preventDefault(), phase);
		timer = setTimeout(() => {
			held = true;
			node.setAttribute(TAKEN_ATTRIBUTE, '');
			handlers.onTake?.();
		}, touchHoldMs());
	}

	node.addEventListener('touchstart', onTouchStart, { passive: true });
	return {
		update(next) {
			handlers = next;
		},
		destroy() {
			finish();
			node.removeEventListener('touchstart', onTouchStart);
		},
	};
};
