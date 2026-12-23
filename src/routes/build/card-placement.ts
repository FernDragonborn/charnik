/*
 * Where a picker's floating card lands.
 *
 * Both cards a picker can open — the hover teaser and the full article popover — sit beside the
 * picker rather than inside it, so reading an option costs the inspector column no height. They are
 * `position: fixed`, which is also what lets them spill over the sheet without a portal: a fixed box
 * is laid out against the viewport, so the pane's `overflow: hidden` never clips it.
 *
 * Horizontally they follow the PICKER, never the entry that was clicked. In a grid the clicked
 * cell's left edge is not the picker's, and anchoring to it would cover the cells to its left along
 * with their take toggles (ui.md §8).
 */

/** Breathing room between the picker and its card, so the take toggle beside a row stays clickable. */
const GAP = 14;
/** How close to the window edge a card may sit. */
const MARGIN = 12;
/** How far above the entry's own top edge the card starts, so the two read as one object. */
const RISE = 10;

/** A region that keeps a place for the article beside the list (`Inspector`, in a narrow window). It says
 *  so in CSS, since only the stylesheet knows the window is that wide. */
const DOCK_SELECTOR = '[data-article-dock]';
const DOCK_PROPERTY = '--article-dock';

function dockOf(picker: HTMLElement): HTMLElement | null {
	const dock = picker.closest<HTMLElement>(DOCK_SELECTOR);
	const isBeside =
		dock && getComputedStyle(dock).getPropertyValue(DOCK_PROPERTY).trim() === 'beside';
	return isBeside ? dock : null;
}

/** Fill the place beside the list, which is the region's own end padding: there is no sheet to spill
 *  over, and a card that floated would cover the options it is being compared with. */
function dockCard(card: HTMLElement, dock: HTMLElement): void {
	const box = dock.getBoundingClientRect();
	const { direction, paddingInlineEnd } = getComputedStyle(dock);
	const width = Number.parseFloat(paddingInlineEnd) - GAP;
	card.style.left = `${direction === 'rtl' ? box.left : box.right - width}px`;
	card.style.top = `${box.top}px`;
	card.style.width = `${width}px`;
	card.style.height = card.style.maxHeight = `${box.height}px`;
}

/**
 * Place `card` beside `picker`, vertically level with `entry`. Written straight onto the element
 * because it is pure viewport geometry measured after paint — the card's own height is an input, so
 * there is nothing to compute before it exists.
 */
export function placeCard(card: HTMLElement, entry: HTMLElement, picker: HTMLElement): void {
	const dock = dockOf(picker);
	if (dock) return dockCard(card, dock);
	card.style.width = card.style.height = '';
	card.style.maxHeight = `${window.innerHeight - MARGIN * 2}px`;
	const box = card.getBoundingClientRect();
	const top = entry.getBoundingClientRect().top - RISE;
	card.style.top = `${Math.min(Math.max(MARGIN, top), Math.max(MARGIN, window.innerHeight - box.height - MARGIN))}px`;

	// The card belongs over the SHEET, which is the side the inspector is not on: before the picker in
	// a left-to-right layout, after it in a mirrored one. Below ~1100px the inspector is the full width
	// and there is no sheet to spill over, so it flips rather than hanging off-screen unread.
	const rail = picker.getBoundingClientRect();
	const beforePicker = rail.left - box.width - GAP;
	const afterPicker = rail.right + GAP;
	const preferred =
		getComputedStyle(picker).direction === 'rtl'
			? afterPicker + box.width <= window.innerWidth - MARGIN
				? afterPicker
				: beforePicker
			: beforePicker >= MARGIN
				? beforePicker
				: afterPicker;
	card.style.left = `${Math.max(MARGIN, Math.min(preferred, window.innerWidth - box.width - MARGIN))}px`;
}

/** The DOM node for one entry of a picker, or the picker itself when that row is not rendered (a
 *  collapsed section, a filtered-out row) — a card still has to land somewhere sensible. */
export function entryElement(picker: HTMLElement, id: string): HTMLElement {
	return picker.querySelector<HTMLElement>(`[data-entry="${CSS.escape(id)}"]`) ?? picker;
}
