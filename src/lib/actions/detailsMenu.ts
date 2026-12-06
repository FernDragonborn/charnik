import type { Action } from 'svelte/action';
import { FOCUSABLE } from './trapFocus';
import { spendDismissingPress } from './spendDismissingPress.ts';

/**
 * A `<details>` used as a dropdown — the compendium's Group, Filter and Edit menus. Native details
 * stays open until its summary is pressed again and knows no keys, so this adds what a menu owes:
 * a press outside closes it, Escape closes it and hands the focus back to its
 * summary, and ↑/↓/Home/End walk its controls, ↓ on the summary opening it onto the first.
 */
export const detailsMenu: Action<HTMLDetailsElement> = (node) => {
	const summary = () => node.querySelector<HTMLElement>(':scope > summary');
	const items = () =>
		[...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el !== summary());

	const onDown = (event: PointerEvent) => {
		if (!node.open || !(event.target instanceof Node) || node.contains(event.target)) return;
		spendDismissingPress(event);
		node.open = false;
	};
	const onKey = (event: KeyboardEvent) => {
		if (event.code === 'Escape' && node.open) {
			event.preventDefault();
			event.stopPropagation();
			node.open = false;
			summary()?.focus();
			return;
		}
		const all = items();
		if (!all.length) return;
		const at =
			document.activeElement instanceof HTMLElement ? all.indexOf(document.activeElement) : -1;
		const step: Record<string, number> = {
			ArrowDown: at < 0 ? 0 : Math.min(all.length - 1, at + 1),
			ArrowUp: at < 0 ? all.length - 1 : Math.max(0, at - 1),
			Home: 0,
			End: all.length - 1,
		};
		const next = step[event.code];
		if (next === undefined || (at < 0 && event.target !== summary())) return;
		event.preventDefault();
		node.open = true;
		all[next]?.focus();
	};
	document.addEventListener('pointerdown', onDown, true);
	node.addEventListener('keydown', onKey);
	return {
		destroy: () => {
			document.removeEventListener('pointerdown', onDown, true);
			node.removeEventListener('keydown', onKey);
		},
	};
};
