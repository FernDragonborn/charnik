import { afterEach, describe, expect, it } from 'vitest';
import { keepFocusOnPage } from './keepFocusOnPage';
import { watchInputModality } from '#lib/stores/input-modality.svelte.ts';

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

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
