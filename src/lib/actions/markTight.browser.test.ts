import { expect, it } from 'vitest';
import { markTight, TIGHT } from './markTight';

const frame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

it('marks a row whose words run past it, and takes the mark off when they fit again', async () => {
	const row = document.createElement('div');
	row.style.cssText = 'display: flex; overflow: hidden; width: 300px; white-space: nowrap';
	row.innerHTML = '<span style="flex: none; width: 100px">Skills</span>'.repeat(2);
	document.body.append(row);
	const action = markTight(row, undefined);
	expect(row.hasAttribute(TIGHT)).toBe(false);
	row.style.width = '150px';
	await frame();
	expect(row.hasAttribute(TIGHT)).toBe(true);
	row.style.width = '300px';
	await frame();
	expect(row.hasAttribute(TIGHT)).toBe(false);
	if (action) action.destroy?.();
	row.remove();
});
