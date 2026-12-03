/**
 * A finger's press that closes a surface is spent on closing it: the click it would become must not
 * reach the row under the finger, where it casts a spell or rolls an attack (audit-ui A4). A mouse
 * press passes through, as on any desktop: there the pointer is aimed, and one click closing a
 * popover and pressing the button under it is what a desktop user expects.
 *
 * Called from a surface's outside-press handler, with the `pointerdown` that closed it.
 */
export function spendDismissingPress(press: PointerEvent): void {
	if (press.pointerType === 'mouse') return;
	const swallow = (click: Event) => {
		click.preventDefault();
		click.stopPropagation();
	};
	const release = () => window.removeEventListener('click', swallow, true);
	window.addEventListener('click', swallow, { capture: true, once: true });
	// the click follows the pointerup in the same dispatch; a press the browser took for a scroll
	// becomes no click at all, and must not eat the next real tap
	window.addEventListener('pointerup', () => setTimeout(release), { capture: true, once: true });
	window.addEventListener('pointercancel', release, { capture: true, once: true });
}
