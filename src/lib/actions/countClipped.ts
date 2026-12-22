import type { Action } from 'svelte/action';

/** A child the row counts when it cannot be seen whole. */
export const CLIP_COUNTED = 'data-clip-counted';

/**
 * Reports how many of a sideways-scrolling row's counted children are out of sight, past either
 * edge (P27's "+N ›"). Measured, because what fits depends on the words, the locale and the window,
 * and re-measured on scroll, resize and any change to the children. A row that does not scroll —
 * one that wraps instead — hides nothing.
 */
export const countClipped: Action<HTMLElement, (count: number) => void> = (row, report) => {
	let reported = -1;
	const measure = (): void => {
		let hidden = 0;
		if (row.scrollWidth > row.clientWidth) {
			const box = row.getBoundingClientRect();
			for (const child of row.querySelectorAll(`[${CLIP_COUNTED}]`)) {
				const at = child.getBoundingClientRect();
				if (at.left < box.left - 1 || at.right > box.right + 1) hidden++;
			}
		}
		if (hidden === reported) return;
		reported = hidden;
		report(hidden);
	};
	const resized = new ResizeObserver(measure);
	resized.observe(row);
	const changed = new MutationObserver(measure);
	changed.observe(row, { childList: true, subtree: true, characterData: true });
	row.addEventListener('scroll', measure, { passive: true });
	measure();
	return {
		update(next) {
			report = next;
		},
		destroy() {
			resized.disconnect();
			changed.disconnect();
			row.removeEventListener('scroll', measure);
		},
	};
};
