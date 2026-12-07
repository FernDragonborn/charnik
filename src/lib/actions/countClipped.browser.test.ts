import { describe, it, expect, beforeEach } from 'vitest';
import { CLIP_COUNTED, CLIP_END, countClipped } from './countClipped';

/** A 200px row of five 60px counted chips and a 40px sticky end; returns it and its last report. */
function row(dir = 'ltr'): { node: HTMLElement; last: () => number } {
	const node = document.createElement('div');
	node.dir = dir;
	node.style.cssText = 'display:flex;overflow-x:auto;width:200px';
	for (let i = 0; i < 5; i++) {
		const chip = document.createElement('span');
		chip.setAttribute(CLIP_COUNTED, '');
		chip.style.cssText = 'flex:none;width:60px;height:20px';
		node.append(chip);
	}
	const end = document.createElement('span');
	end.setAttribute(CLIP_END, '');
	end.style.cssText = 'flex:none;width:40px;position:sticky;inset-inline-end:0';
	node.append(end);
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

	it('counts what the pinned end covers and what is past the edge, and recounts on scroll', async () => {
		const { node, last } = row();
		// 160px before the end: two whole chips, the third under the end
		expect(last()).toBe(3);
		node.scrollLeft = 10;
		await frame();
		// the first chip slid past the start, and the third under the end
		expect(last()).toBe(4);
		node.scrollLeft = node.scrollWidth;
		await frame();
		expect(last()).toBe(3);
	});

	it('reads a right-to-left row from its other side', () => {
		const { last } = row('rtl');
		expect(last()).toBe(3);
	});

	it('recounts when a chip goes', async () => {
		const { node, last } = row();
		node.querySelectorAll(`[${CLIP_COUNTED}]`)[4].remove();
		node.querySelectorAll(`[${CLIP_COUNTED}]`)[3].remove();
		await frame();
		expect(last()).toBe(1);
	});
});
