/*
 * A notice stands where the press that raised it was. A pane the player works in — the builder's
 * inspector — anchors the toaster to its own head: the card drops in under the pane's title, the
 * pane's width, instead of at the top centre across the screen from the press. While no pane
 * anchors it, or the pane is not on screen (a drawer closed), the toaster keeps its own place.
 */

/** Whether a pane holds the notices now; the layout reads it to drop them from the top. */
export const noticeAnchor = $state({ held: false });

const ANCHORED_ATTRIBUTE = 'data-notice-anchored';

export interface NoticeAnchorOptions {
	/** The pane's title, which the notice stands under while it is in view: the first of these
	 *  selectors that matches, in this order. */
	title: readonly string[];
}

/** Anchor the notices to this pane's head while it is on screen. */
export function anchorNotices(node: HTMLElement, options: NoticeAnchorOptions) {
	const root = node.ownerDocument.documentElement;
	let titleSelectors = options.title;

	function release(): void {
		root.removeAttribute(ANCHORED_ATTRIBUTE);
		noticeAnchor.held = false;
	}

	function place(): void {
		const pane = node.getBoundingClientRect();
		if (pane.width === 0 || pane.height === 0) return release();
		const style = getComputedStyle(node);
		const start = parseFloat(style.paddingInlineStart);
		const end = parseFloat(style.paddingInlineEnd);
		const title = titleSelectors
			.map((selector) => node.querySelector(selector))
			.find((found) => found !== null)
			?.getBoundingClientRect();
		// under the title while it is in view; at the pane's top once it has scrolled away
		const top = Math.max(pane.top + parseFloat(style.paddingBlockStart), title?.bottom ?? 0);
		const rtl = style.direction === 'rtl';
		root.style.setProperty('--notice-left', `${rtl ? pane.left + end : pane.left + start}px`);
		root.style.setProperty('--notice-top', `${top}px`);
		root.style.setProperty('--notice-width', `${pane.width - start - end}px`);
		root.setAttribute(ANCHORED_ATTRIBUTE, '');
		noticeAnchor.held = true;
	}

	const resized = new ResizeObserver(place);
	resized.observe(node);
	// what is inside changes the title's height (a pane opened, a step of the walk), and a scroll
	// moves it: both re-place
	const changed = new MutationObserver(place);
	changed.observe(node, { childList: true, subtree: true });
	node.addEventListener('scroll', place, { passive: true, capture: true });
	window.addEventListener('resize', place);
	place();

	return {
		update(next: NoticeAnchorOptions) {
			titleSelectors = next.title;
			place();
		},
		destroy() {
			resized.disconnect();
			changed.disconnect();
			node.removeEventListener('scroll', place, { capture: true });
			window.removeEventListener('resize', place);
			release();
		},
	};
}
