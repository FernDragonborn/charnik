import { expect, it } from 'vitest';
import { playFromStart } from './playFromStart';

/** What mounting a heavy block costs: the thread is taken for longer than the entrance lasts. */
const blockFor = (ms: number) => {
	const until = performance.now() + ms;
	while (performance.now() < until);
};

it('an entrance whose first frame outlasts it is still played from the start', async () => {
	const style = document.createElement('style');
	style.textContent =
		'@keyframes opens { from { max-height: 0 } } .opening { animation: opens 160ms }';
	document.head.append(style);
	const node = document.createElement('div');
	node.className = 'opening';
	document.body.append(node);
	const seen: number[] = [];
	const done = new Promise((resolve) => node.addEventListener('animationend', resolve));
	playFromStart(node, undefined);
	const [entrance] = node.getAnimations();
	const watch = () => {
		if (!entrance || entrance.playState === 'finished') return;
		seen.push(Number(entrance.currentTime));
		requestAnimationFrame(watch);
	};
	requestAnimationFrame(watch);
	requestAnimationFrame(() => blockFor(250));
	await done;
	expect(seen[0]).toBe(0);
	// the frame after the blocked one stands near the start, not past the end
	expect(seen.find((time) => time > 0)).toBeLessThan(80);
	node.remove();
	style.remove();
});
