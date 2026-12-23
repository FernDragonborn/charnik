/**
 * A toast floats over a list and is no part of it, so a finger drawn on the card, or a wheel turned
 * over it, scrolls nothing: for as long as a card stands, the list under it is dead there. This hands
 * the vertical part of both to the list. Letting the press itself through instead would cast the
 * spell that happens to lie under the card.
 */
const TOAST = '[data-sonner-toast]';
const LINE_PX = 16;

const toastAt = (event: Event): Element | null =>
	event.target instanceof Element ? event.target.closest(TOAST) : null;

/** What scrolls under the card: at the point first, then at its top and bottom edge, since a card may
 *  lie half over a list and half over the bar beside it. */
function scrollerUnder(card: Element, x: number, y: number): Element | null {
	const { top, bottom } = card.getBoundingClientRect();
	for (const at of [y, top + 1, bottom - 1]) {
		const scroller = scrollerAt(card.ownerDocument, x, at);
		if (scroller) return scroller;
	}
	return null;
}

/** The nearest box at the point, the toast aside, that overflows and scrolls down the page. */
function scrollerAt(doc: Document, x: number, y: number): Element | null {
	const under = doc.elementsFromPoint(x, y).find((element) => !element.closest(TOAST));
	for (let at = under ?? null; at; at = at.parentElement) {
		if (at.scrollHeight <= at.clientHeight) continue;
		if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
	}
	return null;
}

export function scrollUnderToast(doc: Document = document): () => void {
	const listening = new AbortController();
	const passive = { passive: true, signal: listening.signal };
	let drag: { scroller: Element; finger: number; y: number } | undefined;

	doc.addEventListener(
		'wheel',
		(event) => {
			const card = toastAt(event);
			if (event.deltaY === 0 || event.ctrlKey || !card) return;
			const turned =
				event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * LINE_PX : event.deltaY;
			scrollerUnder(card, event.clientX, event.clientY)?.scrollBy({
				top: turned,
				behavior: 'instant',
			});
		},
		passive,
	);
	doc.addEventListener(
		'touchstart',
		(event) => {
			drag = undefined;
			const touch = event.touches[0];
			const card = toastAt(event);
			if (!touch || event.touches.length !== 1 || !card) return;
			const scroller = scrollerUnder(card, touch.clientX, touch.clientY);
			if (scroller) drag = { scroller, finger: touch.identifier, y: touch.clientY };
		},
		passive,
	);
	doc.addEventListener(
		'touchmove',
		(event) => {
			const touch = event.touches[0];
			if (!drag || touch?.identifier !== drag.finger) return;
			drag.scroller.scrollBy({ top: drag.y - touch.clientY, behavior: 'instant' });
			drag.y = touch.clientY;
		},
		passive,
	);
	const letGo = () => (drag = undefined);
	doc.addEventListener('touchend', letGo, passive);
	doc.addEventListener('touchcancel', letGo, passive);
	return () => listening.abort();
}
