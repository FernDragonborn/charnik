/*
 * While the walk is on, the sheet follows it: the place the current step is about scrolls into the
 * middle of the sheet. What the place looks like lit is `build.css` (`.guided`).
 */
import { Tween } from 'svelte/motion';
import { cubicOut } from 'svelte/easing';
import { motion } from '#lib/stores/motion.svelte.ts';

const SCROLL_MS = 420;

/** Slides `sheet` until the place the inspector is about stands in its middle, or as near as it goes. */
export function scrollToInspected(sheet: HTMLElement): () => void {
	const place = sheet.querySelector<HTMLElement>('[data-inspected]');
	if (!place) return () => {};
	const box = place.getBoundingClientRect();
	const view = sheet.getBoundingClientRect();
	const wanted = sheet.scrollTop + box.top - view.top - (view.height - box.height) / 2;
	const to = Math.max(0, Math.min(wanted, sheet.scrollHeight - sheet.clientHeight));
	if (motion.reduced) {
		sheet.scrollTop = to;
		return () => {};
	}
	const top = new Tween(sheet.scrollTop, { duration: SCROLL_MS, easing: cubicOut });
	void top.set(to);
	const stopFollowing = $effect.root(() => {
		$effect(() => {
			sheet.scrollTop = top.current;
		});
	});
	// a hand on the sheet outranks the walk
	const stop = () => {
		stopFollowing();
		sheet.removeEventListener('wheel', stop);
		sheet.removeEventListener('pointerdown', stop);
	};
	sheet.addEventListener('wheel', stop, { passive: true });
	sheet.addEventListener('pointerdown', stop);
	return stop;
}
