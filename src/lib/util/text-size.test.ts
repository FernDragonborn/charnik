import { describe, expect, it } from 'vitest';
import { TEXT_SIZE, textSizeOnScreen } from './text-size';

describe('text size', () => {
	it('draws a known step as itself and an unknown save as standard', () => {
		expect(textSizeOnScreen(TEXT_SIZE.larger)).toBe(TEXT_SIZE.larger);
		expect(textSizeOnScreen('enormous')).toBe(TEXT_SIZE.standard);
	});
});
