import type { Action } from 'svelte/action';

/** How far a finger draws before a pull commits: a gesture's distance, as touchHoldMs() is its time. */
export const PULL_COMMIT_PX = 48;

export interface PullToRevealOptions {
	/** The scrolling content: a pull starts only when it stands at its very top, so a finger
	 *  scrolling back up the list never pulls by accident. */
	scroller: () => HTMLElement | undefined;
	onPull: (distance: number) => void;
	onRelease: (committed: boolean) => void;
}

/** Whether the press lands in a list inside the node that is scrolled off its top: drawing down
 *  there scrolls that list back, as a drawer whose picker scrolls itself has. */
const inScrolledList = (target: EventTarget | null, node: HTMLElement): boolean => {
	for (let at = target instanceof Element ? target : null; at && at !== node; at = at.parentElement)
		if (at.scrollTop > 0) return true;
	return false;
};

/** A finger drawing the node down from the top reveals what hides above it, as a chat app's archive. */
export const pullToReveal: Action<HTMLElement, PullToRevealOptions> = (node, initial) => {
	let options = initial;
	let startY: number | undefined;
	let distance = 0;
	const onStart = (event: TouchEvent) => {
		const touch = event.touches.length === 1 ? event.touches.item(0) : null;
		const scroller = options.scroller();
		startY =
			touch && (!scroller || scroller.scrollTop <= 0) && !inScrolledList(event.target, node)
				? touch.clientY
				: undefined;
		distance = 0;
	};
	const onMove = (event: TouchEvent) => {
		const touch = event.touches.item(0);
		if (startY === undefined || !touch) return;
		distance = Math.max(0, touch.clientY - startY);
		options.onPull(distance);
	};
	const onEnd = () => {
		if (startY === undefined) return;
		startY = undefined;
		options.onRelease(distance >= PULL_COMMIT_PX);
	};
	node.addEventListener('touchstart', onStart, { passive: true });
	node.addEventListener('touchmove', onMove, { passive: true });
	node.addEventListener('touchend', onEnd);
	node.addEventListener('touchcancel', onEnd);
	return {
		update(next: PullToRevealOptions) {
			options = next;
		},
		destroy() {
			node.removeEventListener('touchstart', onStart);
			node.removeEventListener('touchmove', onMove);
			node.removeEventListener('touchend', onEnd);
			node.removeEventListener('touchcancel', onEnd);
		},
	};
};
