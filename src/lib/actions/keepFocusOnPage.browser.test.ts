import { afterEach, describe, expect, it } from 'vitest';
import { keepFocusOnPage } from './keepFocusOnPage';
import { watchInputModality } from '#lib/stores/input-modality.svelte.ts';

/** Two frames: where the engine is silent about a removal, the rescue is asked for a microtask after
 *  it, and so stands behind a frame this test asked for at once. */
const frame = () =>
	new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

describe('keepFocusOnPage', () => {
	let stop = () => {};
	afterEach(() => {
		stop();
		document.body.innerHTML = '';
	});

	it('moves the focus of a removed control to its surviving region', async () => {
		document.body.innerHTML =
			'<section><button id="gone">x</button><button id="next">y</button></section>';
		stop = keepFocusOnPage();
		document.getElementById('gone')?.focus();
		document.getElementById('gone')?.remove();
		await frame();
		expect(document.activeElement?.id).toBe('next');
	});

	it('says a removal with one focusout, whatever the engine says of its own', async () => {
		document.body.innerHTML = '<section><button id="gone">x</button><button>y</button></section>';
		stop = keepFocusOnPage();
		let heard = 0;
		document.querySelector('section')?.addEventListener('focusout', () => heard++);
		document.getElementById('gone')?.focus();
		document.getElementById('gone')?.remove();
		await frame();
		expect(heard).toBe(1);
	});

	it('leaves a blur onto nothing alone', async () => {
		document.body.innerHTML = '<section><button id="stay">x</button><button>y</button></section>';
		stop = keepFocusOnPage();
		const stay = document.getElementById('stay');
		stay?.focus();
		stay?.blur();
		await frame();
		expect(document.activeElement).toBe(document.body);
	});

	it('leaves the focus where a finger left it, until a key is pressed', async () => {
		const page = '<section><button id="gone">x</button><button id="next">y</button></section>';
		document.body.innerHTML = page;
		const stopFocus = keepFocusOnPage();
		const stopInput = watchInputModality();
		stop = () => (stopFocus(), stopInput());
		const removeFocused = async () => {
			document.getElementById('gone')?.focus();
			document.getElementById('gone')?.remove();
			await frame();
		};
		document.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }));
		await removeFocused();
		expect(document.activeElement).toBe(document.body);

		document.body.innerHTML = page;
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
		await removeFocused();
		expect(document.activeElement?.id).toBe('next');
	});
});
