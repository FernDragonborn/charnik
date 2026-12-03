import { FOCUSABLE } from './trapFocus';

/**
 * A control that removes itself — ✕ on a concentration, the hit that turns the hit-point block into
 * its saves — drops the keyboard's focus on the page (audit-ui A10). Called with the press that
 * acted, it puts the focus back near where it was once the screen has redrawn: on `prefer` when that
 * is there, else on the first control of the same region. A focus already somewhere is left alone.
 */
export function rescueFocus(press: Event, prefer?: string): void {
	const from = press.currentTarget instanceof Element ? press.currentTarget : null;
	const region = from?.closest('[data-region]') ?? null;
	requestAnimationFrame(() => {
		const active = document.activeElement;
		if (active && active !== document.body) return;
		const preferred = prefer ? document.querySelector<HTMLElement>(prefer) : null;
		const target =
			preferred ?? (region?.isConnected ? region.querySelector<HTMLElement>(FOCUSABLE) : null);
		target?.focus({ preventScroll: true });
	});
}
