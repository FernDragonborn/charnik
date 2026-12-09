import { walkInlineOptions } from '#lib/util/option-walk.ts';
import { FOCUSABLE } from './trapFocus.ts';

/** One Tab stop for a strip of controls. Fields retain Tab and their own editing keys. */
export function toolbarKeys(node: HTMLElement) {
	const controls = new Set<HTMLElement>();
	let current: HTMLElement | undefined;
	const selector = `${FOCUSABLE}, [tabindex]`;
	const refresh = (focused?: EventTarget | null) => {
		const visible = [...node.querySelectorAll<HTMLElement>(selector)].filter(
			(control) =>
				!control.matches('input, textarea, select, [contenteditable], :disabled') &&
				(control.tabIndex >= 0 || controls.has(control)) &&
				control.checkVisibility({ visibilityProperty: true }),
		);
		current =
			visible.find((control) => control === focused) ??
			visible.find((control) => control === current) ??
			visible[0];
		for (const control of visible) {
			controls.add(control);
			const index = control === current ? 0 : -1;
			if (control.tabIndex !== index) control.tabIndex = index;
		}
		for (const control of controls) {
			if (!node.contains(control)) controls.delete(control);
		}
		return visible;
	};
	const onFocus = (event: FocusEvent) => refresh(event.target);
	const onKey = (event: KeyboardEvent) => {
		if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
			return;
		const visible = refresh();
		const at = visible.findIndex((control) => control === event.target);
		if (at < 0) return;
		walkInlineOptions(event, {
			ids: visible.map((_, index) => String(index)),
			previewId: String(at),
			onpreview: (id) => visible[Number(id)]?.focus(),
		});
	};
	const observer = new MutationObserver(() => refresh(document.activeElement));
	observer.observe(node, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ['tabindex', 'disabled', 'hidden', 'class'],
	});
	refresh();
	node.addEventListener('focusin', onFocus);
	node.addEventListener('keydown', onKey);
	return {
		destroy() {
			observer.disconnect();
			node.removeEventListener('focusin', onFocus);
			node.removeEventListener('keydown', onKey);
		},
	};
}
