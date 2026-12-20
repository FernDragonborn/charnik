import type { Action } from 'svelte/action';
import { PULL_COMMIT_PX } from './pullToReveal.ts';

/** A swipe's step: to the next item in reading order, or the one before it. */
export type SwipeStep = 1 | -1;

/** How much more sideways than up or down a stroke must be to count as a swipe, not a scroll. */
const SIDEWAYS_OVER_DOWN = 2;

/** What a finger's stroke asks for: a step, or nothing when it was short or mostly a scroll. Next is
 *  a stroke against the reading direction — to the left in English, to the right in Arabic. */
export function swipeStep(dx: number, dy: number, rtl: boolean): SwipeStep | null {
	if (Math.abs(dx) < PULL_COMMIT_PX || Math.abs(dx) < SIDEWAYS_OVER_DOWN * Math.abs(dy))
		return null;
	const towardStart = dx < 0;
	return towardStart !== rtl ? 1 : -1;
}

/** A stroke that starts on something that takes a sideways stroke itself is that thing's: a row
 *  that scrolls sideways, a field, a range. */
function ownsSidewaysStroke(target: EventTarget | null, root: HTMLElement): boolean {
	for (let node = target instanceof Element ? target : null; node && node !== root;) {
		if (node.matches('input, textarea, select, [contenteditable]')) return true;
		const { overflowX } = getComputedStyle(node);
		if ((overflowX === 'auto' || overflowX === 'scroll') && node.scrollWidth > node.clientWidth)
			return true;
		node = node.parentElement;
	}
	return false;
}

/** A finger drawn sideways across the node steps to the next or the previous of what it shows. */
export const swipeSideways: Action<HTMLElement, (step: SwipeStep) => void> = (node, initial) => {
	let onSwipe = initial;
	let start: { x: number; y: number } | undefined;
	const onStart = (event: TouchEvent) => {
		const touch = event.touches.length === 1 ? event.touches.item(0) : null;
		start =
			touch && !ownsSidewaysStroke(event.target, node)
				? { x: touch.clientX, y: touch.clientY }
				: undefined;
	};
	const onEnd = (event: TouchEvent) => {
		const touch = event.changedTouches.item(0);
		if (!start || !touch) return;
		const step = swipeStep(
			touch.clientX - start.x,
			touch.clientY - start.y,
			getComputedStyle(node).direction === 'rtl',
		);
		start = undefined;
		if (step) onSwipe(step);
	};
	const onCancel = () => (start = undefined);
	node.addEventListener('touchstart', onStart, { passive: true });
	node.addEventListener('touchend', onEnd);
	node.addEventListener('touchcancel', onCancel);
	return {
		update: (next) => (onSwipe = next),
		destroy: () => {
			node.removeEventListener('touchstart', onStart);
			node.removeEventListener('touchend', onEnd);
			node.removeEventListener('touchcancel', onCancel);
		},
	};
};
