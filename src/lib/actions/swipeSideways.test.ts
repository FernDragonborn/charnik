import { describe, expect, it } from 'vitest';
import { swipeStep } from './swipeSideways.ts';

describe('a sideways swipe', () => {
	it('steps to the next against the reading direction and back with it', () => {
		expect(swipeStep(-80, 10, false)).toBe(1);
		expect(swipeStep(80, 10, false)).toBe(-1);
		expect(swipeStep(-80, 10, true)).toBe(-1);
		expect(swipeStep(80, 10, true)).toBe(1);
	});

	it('is nothing when short or mostly a scroll', () => {
		expect(swipeStep(-30, 0, false)).toBeNull();
		expect(swipeStep(-80, 60, false)).toBeNull();
	});
});
