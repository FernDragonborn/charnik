import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { scrollUnderToast } from './scrollUnderToast';
import { touchEvent, touchPoint } from '../../test-support/touch.ts';

describe('scrollUnderToast · a list goes on scrolling under a card', () => {
	let stage: HTMLElement;
	let list: HTMLElement;
	let card: HTMLElement;
	let stop: () => void;

	beforeEach(() => {
		stage = document.createElement('div');
		stage.innerHTML =
			'<div class="list" style="position:fixed;inset:0;overflow:auto"><div style="height:5000px"></div></div>' +
			'<div data-sonner-toast style="position:fixed;top:100px;left:0;width:200px;height:80px"><p>said</p></div>';
		document.body.append(stage);
		const [first, second] = stage.children;
		if (!(first instanceof HTMLElement) || !(second instanceof HTMLElement))
			throw new Error('stage');
		[list, card] = [first, second];
		stop = scrollUnderToast();
	});
	afterEach(() => {
		stop();
		stage.remove();
	});

	const finger = (type: string, target: Element, y: number) =>
		target.dispatchEvent(
			touchEvent(type, {
				bubbles: true,
				touches: [touchPoint({ identifier: 1, target, clientX: 50, clientY: y })],
			}),
		);

	it('follows a finger drawn on the card, both ways', () => {
		finger('touchstart', card, 150);
		finger('touchmove', card, 110);
		finger('touchmove', card, 50);
		expect(list.scrollTop).toBe(100);
		finger('touchmove', card, 80);
		expect(list.scrollTop).toBe(70);
	});

	it('takes the wheel turned over the card', () => {
		card.dispatchEvent(
			new WheelEvent('wheel', { bubbles: true, deltaY: 120, clientX: 50, clientY: 130 }),
		);
		expect(list.scrollTop).toBe(120);
	});

	it('finds the list when the finger is on the half of the card that is past it', () => {
		list.style.bottom = `${String(window.innerHeight - 140)}px`;
		finger('touchstart', card, 170);
		finger('touchmove', card, 120);
		expect(list.scrollTop).toBe(50);
	});

	it('leaves a gesture off the card to the browser', () => {
		finger('touchstart', list, 400);
		finger('touchmove', list, 300);
		list.dispatchEvent(
			new WheelEvent('wheel', { bubbles: true, deltaY: 120, clientX: 50, clientY: 400 }),
		);
		expect(list.scrollTop).toBe(0);
	});
});
