import type { Action } from 'svelte/action';

/** A child the row counts when it cannot be seen whole. */
export const CLIP_COUNTED = 'data-clip-counted';
/** The part of the row pinned to its inline end: what stands under it is hidden too. */
export const CLIP_END = 'data-clip-end';

/**
 * Reports how many of a sideways-scrolling row's counted children are out of sight, past either
 * edge or under its pinned end (P27's "+N ›"). Measured, because what fits depends on the words, the
 * locale and the window, and re-measured on scroll, resize and any change to the children.
 */
export const countClipped: Action<HTMLElement, (count: number) => void> = (row, report) => {
	let reported = -1;
	const measure = (): void => {
		const box = row.getBoundingClientRect();
		const end = row.querySelector(`[${CLIP_END}]`)?.getBoundingClientRect();
		const rtl = getComputedStyle(row).direction === 'rtl';
		const start = rtl ? (end?.right ?? box.left) : box.left;
		const stop = rtl ? box.right : (end?.left ?? box.right);
		let hidden = 0;
		for (const child of row.querySelectorAll(`[${CLIP_COUNTED}]`)) {
			const at = child.getBoundingClientRect();
			if (at.left < start - 1 || at.right > stop + 1) hidden++;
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
