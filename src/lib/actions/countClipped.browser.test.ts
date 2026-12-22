import { describe, it, expect, beforeEach } from 'vitest';
import { CLIP_COUNTED, countClipped } from './countClipped';

/** A 160px row of five 60px counted chips; returns it and its last report. */
function row(dir = 'ltr'): { node: HTMLElement; last: () => number } {
	const node = document.createElement('div');
	node.dir = dir;
	node.style.cssText = 'display:flex;overflow-x:auto;width:160px';
	for (let i = 0; i < 5; i++) {
		const chip = document.createElement('span');
		chip.setAttribute(CLIP_COUNTED, '');
		chip.style.cssText = 'flex:none;width:60px;height:20px';
		node.append(chip);
	}
	document.body.append(node);
	let reported = -1;
	countClipped(node, (count) => (reported = count));
	return { node, last: () => reported };
}

const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

describe('countClipped', () => {
	beforeEach(() => {
		document.body.innerHTML = '';
	});

	it('counts what is past either edge, and recounts on scroll', async () => {
		const { node, last } = row();
		// two whole chips, the third cut by the edge
		expect(last()).toBe(3);
		node.scrollLeft = 10;
		await frame();
		// the first chip slid past the start, and the third is still cut
		expect(last()).toBe(4);
		node.scrollLeft = node.scrollWidth;
		await frame();
		expect(last()).toBe(3);
	});

	it('reads a right-to-left row from its other side', () => {
		const { last } = row('rtl');
		expect(last()).toBe(3);
	});

	it('reports nothing for a row that wraps', () => {
		const { node, last } = row();
		node.style.flexWrap = 'wrap';
		countClipped(node, (count) => expect(count).toBe(0));
		expect(last()).toBe(3);
	});

	it('recounts when a chip goes', async () => {
		const { node, last } = row();
		for (const chip of [...node.querySelectorAll(`[${CLIP_COUNTED}]`)].slice(3)) chip.remove();
		await frame();
		expect(last()).toBe(1);
	});
});
