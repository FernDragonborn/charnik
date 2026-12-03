import { afterEach, describe, expect, it } from 'vitest';
import { keepFocusOnPage } from './keepFocusOnPage';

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
});
