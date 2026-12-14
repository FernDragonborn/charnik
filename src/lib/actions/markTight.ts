import type { Action } from 'svelte/action';

/** On a row whose words do not fit its line; the row's own styles say what gives way. */
export const TIGHT = 'data-tight';

/**
 * Marks a one-line row as tight when its children, at their full words, run past it. Measured, since
 * what fits depends on the words, the locale and the window, and always against the full words: the
 * mark is taken off first, so a row that has room again gets them back.
 */
export const markTight: Action<HTMLElement> = (row) => {
	const measure = (): void => {
		row.removeAttribute(TIGHT);
		if (row.scrollWidth > row.clientWidth) row.setAttribute(TIGHT, '');
	};
	const resized = new ResizeObserver(measure);
	resized.observe(row);
	const changed = new MutationObserver(measure);
	changed.observe(row, { childList: true, subtree: true, characterData: true });
	void document.fonts.ready.then(measure);
	measure();
	return {
		destroy() {
			resized.disconnect();
			changed.disconnect();
		},
	};
};
