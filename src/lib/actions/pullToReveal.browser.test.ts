import { describe, expect, it } from 'vitest';
import { PULL_COMMIT_PX, pullToReveal } from './pullToReveal';
import { touchPoint, touchEvent } from '../../test-support/touch.ts';

/** A finger drawn straight down over `target` by `distance` pixels. */
function drawDown(target: Element, distance: number): void {
	const at = (y: number) => [touchPoint({ identifier: 1, target, clientX: 10, clientY: y })];
	target.dispatchEvent(touchEvent('touchstart', { touches: at(100), bubbles: true }));
	target.dispatchEvent(touchEvent('touchmove', { touches: at(100 + distance), bubbles: true }));
	target.dispatchEvent(touchEvent('touchend', { touches: [], bubbles: true }));
}

describe('pullToReveal', () => {
	const mount = () => {
		const node = document.createElement('div');
		const list = document.createElement('div');
		list.style.cssText = 'height: 50px; overflow: auto';
		list.innerHTML = '<div style="height: 500px">rows</div>';
		node.append(list);
		document.body.append(node);
		const released: boolean[] = [];
		const action = pullToReveal(node, {
			scroller: () => node,
			onPull: () => {},
			onRelease: (committed) => released.push(committed),
		});
		return { node, list, released, destroy: () => (action?.destroy?.(), node.remove()) };
	};

	it('pulls when the list inside stands at its top', () => {
		const { list, released, destroy } = mount();
		drawDown(list, PULL_COMMIT_PX + 10);
		expect(released).toEqual([true]);
		destroy();
	});

	it('leaves a list scrolled off its top to scroll back, rather than pulling', () => {
		const { list, released, destroy } = mount();
		list.scrollTop = 100;
		drawDown(list.firstElementChild ?? list, PULL_COMMIT_PX + 10);
		expect(released).toEqual([]);
		destroy();
	});
});
