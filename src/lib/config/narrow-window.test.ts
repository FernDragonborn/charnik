import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { FINGER_QUERY, NARROW_WINDOW_QUERY } from './narrow-window.ts';

/** `@custom-media --name (condition);` → the condition, by name. */
function customMedia(): Map<string, string> {
	const sheet = readFileSync(new URL('../styles/media.css', import.meta.url), 'utf8');
	return new Map(
		[...sheet.matchAll(/@custom-media\s+(--[\w-]+)\s+([^;]+);/g)].map((m) => [
			m[1] ?? '',
			m[2] ?? '',
		]),
	);
}

describe('the media conditions code and stylesheets name', () => {
	it('are the same conditions on both sides', () => {
		const named = customMedia();
		expect(named.get('--finger')).toBe(FINGER_QUERY);
		expect(named.get('--narrow-window')).toBe(NARROW_WINDOW_QUERY);
	});
});
