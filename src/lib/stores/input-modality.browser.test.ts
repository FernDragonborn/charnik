import { afterEach, describe, expect, it } from 'vitest';
import { INPUT, inputModality, watchInputModality } from './input-modality.svelte.ts';

const press = (pointerType: string) =>
	document.dispatchEvent(new PointerEvent('pointerdown', { pointerType }));
const key = (target: EventTarget, init: KeyboardEventInit) =>
	target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));

describe('the input in use', () => {
	let stop = () => {};
	afterEach(() => {
		stop();
		document.body.innerHTML = '';
	});

	it('is the last press, and says so on <html>', () => {
		stop = watchInputModality();
		press('touch');
		expect(inputModality.current).toBe(INPUT.finger);
		expect(document.documentElement.dataset.input).toBe(INPUT.finger);
		press('mouse');
		expect(inputModality.current).toBe(INPUT.mouse);
		press('pen');
		expect(inputModality.byFinger).toBe(true);
	});

	it('takes a mouse that only moves', () => {
		stop = watchInputModality();
		press('touch');
		document.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse' }));
		expect(inputModality.current).toBe(INPUT.mouse);
	});

	it("takes a key outside a field, but not the phone's own keyboard typing in one", () => {
		document.body.innerHTML = '<input id="field" /><button id="button">b</button>';
		stop = watchInputModality();
		const field = document.getElementById('field');
		const button = document.getElementById('button');
		if (!field || !button) throw new Error('fixture');
		press('touch');
		key(field, { key: 'a', code: 'KeyA' });
		key(field, { key: 'Unidentified' });
		expect(inputModality.current).toBe(INPUT.finger);
		key(field, { key: 'Tab', code: 'Tab' });
		expect(inputModality.current).toBe(INPUT.keyboard);
		press('touch');
		key(button, { key: 'Enter', code: 'Enter' });
		expect(inputModality.current).toBe(INPUT.keyboard);
	});
});
