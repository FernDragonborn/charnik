import type { Action } from 'svelte/action';

/**
 * Play an element's entrance from its first frame, however long that frame took.
 *
 * A CSS animation's clock starts with the frame that mounts the element, and that frame also builds
 * and lays out everything inside it. An animation of a HEIGHT runs on the same thread, so whatever
 * the mount took is already gone from it when the next frame is drawn: 160ms of motion played half,
 * or not at all, the first time. The clock is held at the start until the opening frame is on screen.
 * Opacity and transform alone do not need this: the browser starts their clock after the first paint.
 */
export const playFromStart: Action<HTMLElement> = (node) => {
	const entrance = node.getAnimations();
	for (const animation of entrance) animation.pause();
	let frame = requestAnimationFrame(() => {
		frame = requestAnimationFrame(() => {
			for (const animation of entrance) animation.play();
		});
	});
	return { destroy: () => cancelAnimationFrame(frame) };
};
